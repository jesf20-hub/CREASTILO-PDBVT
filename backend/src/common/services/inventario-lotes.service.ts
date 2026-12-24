import { pisoFolio, prefijoFolio } from '../../sync/modo';
import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma, TipoMovimientoInventario, TipoReferenciaMovimiento } from '@prisma/client';
import { AHORA_UTC, sacarDeLote } from '../utils/lotes-sql';

type Tx = Prisma.TransactionClient;

/** Una parte de la mercancía que se mueve, con el lote del que salió (o sin lote). */
export interface Porcion {
  loteId: number | null;
  numeroLote: string | null;
  cantidad: number;
  costo: number;
  fechaCaducidad: string | null;
  fechaIngreso: string | null;
  proveedorId: number | null;
}

interface Base {
  productoId: number;
  almacenId: number;
  tipo: TipoMovimientoInventario;
  referenciaTipo?: TipoReferenciaMovimiento | null;
  referenciaId?: number | null;
  usuarioId: number;
  observaciones?: string | null;
}

const EPS = 0.00001;
const fecha = (d: unknown): string | null => (d ? new Date(d as string).toISOString().slice(0, 10) : null);

/**
 * Caducidad de un lote cuando le vuelve a entrar mercancía: la más próxima, para que PEPS
 * lo venda primero y una caducidad corta no quede escondida. Si el lote ya estaba vacío,
 * manda la de lo que entra. Antes nunca cambiaba (Fase 6, ADR-016).
 */
export function caducidadAlUnir(lote: { cantidad: number; fechaCaducidad: Date | null } | null, entrante: Date | null): Date | null {
  const actual = lote?.fechaCaducidad ?? null;
  if (!lote || lote.cantidad <= EPS || !actual || !entrante) return entrante ?? actual;
  return entrante < actual ? entrante : actual;
}

/**
 * Deja libre un número de lote que se vuelve a usar con otra caducidad. Si la fila de ese
 * número ya está vacía y lo que entra caduca otro día, la fila vieja se queda con su
 * caducidad bajo el nombre `número·id` y el número queda para la fila nueva. Así, si
 * regresa mercancía vendida antes (devolución o cancelación por loteId), vuelve a su fila
 * y no toma la caducidad nueva. Devuelve si la archivó (ADR-016).
 */
export async function liberarNumeroDeLote(
  tx: Pick<Tx, 'productoLote'>,
  llave: { productoId: number; almacenId: number; numeroLote: string },
  caducidad: Date | null,
): Promise<boolean> {
  const previo = await tx.productoLote.findUnique({
    where: { productoId_almacenId_numeroLote: llave },
    select: { id: true, cantidadActual: true, fechaCaducidad: true },
  });
  if (!previo || Number(previo.cantidadActual) > EPS || !previo.fechaCaducidad || !caducidad) return false;
  if (fecha(previo.fechaCaducidad) === fecha(caducidad)) return false;
  const sufijo = `·${previo.id}`;
  await tx.productoLote.update({
    where: { id: previo.id },
    data: { numeroLote: llave.numeroLote.slice(0, 50 - sufijo.length) + sufijo, estatus: 'AGOTADO' },
  });
  return true;
}

/**
 * Movimientos de inventario que respetan los lotes (Fase 2).
 *
 * La salida reparte PEPS (primero lo que caduca antes) y devuelve de qué lotes
 * salió; la entrada vuelve a poner esas porciones en lotes con el mismo número,
 * costo y caducidad. Así un traspaso, la carga de una camioneta o la cancelación
 * de una merma no pierden el costo ni la caducidad de la mercancía.
 * Todo corre dentro de la transacción de quien llama.
 */
@Injectable()
export class InventarioLotesService {
  /** Toma `cantidad` de las porciones, en orden. Sirve para recibir o regresar solo una parte. */
  static tomar(porciones: Porcion[], cantidad: number): Porcion[] {
    const out: Porcion[] = [];
    let resta = cantidad;
    for (const p of porciones) {
      if (resta <= EPS) break;
      const toma = Math.min(resta, p.cantidad);
      if (toma > EPS) out.push({ ...p, cantidad: toma });
      resta -= toma;
    }
    return out;
  }

  /**
   * De qué lotes y a qué costo saldría `cantidad` si se sacara ahora, sin mover nada ni
   * bloquear filas. Mismo orden que `salida` (primero lo que caduca antes). Sirve para
   * mostrar el costo de una merma antes de guardarla (Fase 5, ADR-015).
   */
  async estimarSalida(db: Pick<Tx, 'producto' | '$queryRawUnsafe'>, productoId: number, almacenId: number, cantidad: number) {
    const producto = await db.producto.findUnique({ where: { id: productoId } });
    if (!producto) throw new BadRequestException(`Producto ${productoId} no encontrado`);
    const [inv] = await db.$queryRawUnsafe<any[]>(
      `SELECT "existencia_actual", "ultimo_costo", "costo_promedio" FROM "inventario" WHERE "producto_id" = $1 AND "almacen_id" = $2`,
      productoId, almacenId,
    );
    const disponible = inv ? Number(inv.existencia_actual) : 0;
    const costoBase = inv ? Number(inv.ultimo_costo) || Number(inv.costo_promedio) || 0 : 0;
    const porciones: { numeroLote: string | null; cantidad: number; costo: number; fechaCaducidad: string | null }[] = [];
    let resta = Math.min(cantidad, Math.max(0, disponible));
    if (producto.aplicaLote && resta > EPS) {
      const lotes = await db.$queryRawUnsafe<any[]>(
        `SELECT "numero_lote", "cantidad_actual", "costo_unitario", "fecha_caducidad"
         FROM "producto_lotes"
         WHERE "producto_id" = $1 AND "almacen_id" = $2 AND "estatus" = 'DISPONIBLE' AND "cantidad_actual" > 0
         ORDER BY "fecha_caducidad" ASC NULLS LAST, "fecha_ingreso" ASC, "id" ASC`,
        productoId, almacenId,
      );
      for (const l of lotes) {
        if (resta <= EPS) break;
        const toma = Math.min(resta, Number(l.cantidad_actual));
        porciones.push({ numeroLote: l.numero_lote, cantidad: toma, costo: Number(l.costo_unitario) > 0 ? Number(l.costo_unitario) : costoBase, fechaCaducidad: fecha(l.fecha_caducidad) });
        resta -= toma;
      }
    }
    if (resta > EPS) porciones.push({ numeroLote: null, cantidad: resta, costo: costoBase, fechaCaducidad: null });
    const costo = Math.round(porciones.reduce((s, p) => s + p.cantidad * p.costo, 0) * 100) / 100;
    return { disponible, alcanza: disponible + EPS >= cantidad, costo, porciones };
  }

  /** Lo que queda de las porciones después de tomar `cantidad` (la cola de `tomar`). */
  static resto(porciones: Porcion[], cantidad: number): Porcion[] {
    const out: Porcion[] = [];
    let salta = cantidad;
    for (const p of porciones) {
      const queda = p.cantidad - Math.max(0, Math.min(salta, p.cantidad));
      salta -= p.cantidad - queda;
      if (queda > EPS) out.push({ ...p, cantidad: queda });
    }
    return out;
  }

  /**
   * Saca mercancía de un almacén. Con `parcial`, saca lo que haya (puede ser 0);
   * sin él, falla si no alcanza.
   *
   * Con `deLotes` no reparte PEPS: saca exactamente de esos lotes (o sin lote) al costo
   * indicado. Sirve para dar de baja la mercancía que acaba de regresar a su lote o un
   * lote completo (Fase 5, ADR-015). La suma de `deLotes` debe ser `cantidad`.
   */
  async salida(
    tx: Tx,
    a: Base & { cantidad: number; parcial?: boolean; deLotes?: { loteId: number | null; cantidad: number; costo: number }[] },
  ): Promise<Porcion[]> {
    const producto = await tx.producto.findUnique({ where: { id: a.productoId } });
    if (!producto) throw new BadRequestException(`Producto ${a.productoId} no encontrado`);

    const [inv] = await tx.$queryRawUnsafe<any[]>(
      `SELECT * FROM "inventario" WHERE "producto_id" = $1 AND "almacen_id" = $2 FOR UPDATE`,
      a.productoId, a.almacenId,
    );
    const existencia = inv ? Number(inv.existencia_actual) : 0;
    let cantidad = a.cantidad;
    if (existencia + EPS < cantidad) {
      if (!a.parcial) {
        throw new BadRequestException(`Stock insuficiente: ${producto.descripcionCorta}. Disponible: ${existencia}`);
      }
      cantidad = Math.max(0, existencia);
    }
    if (cantidad <= EPS) return [];

    const costoBase = Number(inv.ultimo_costo) || Number(inv.costo_promedio) || 0;
    const porciones: Porcion[] = [];
    let resta = cantidad;
    if (a.deLotes) {
      for (const d of a.deLotes) {
        if (resta <= EPS) break;
        let toma = Math.min(resta, d.cantidad);
        if (toma <= EPS) continue;
        if (d.loteId) {
          const [l] = await tx.$queryRawUnsafe<any[]>(
            `SELECT "id", "numero_lote", "cantidad_actual", "fecha_caducidad", "fecha_ingreso", "proveedor_id", "producto_id", "almacen_id"
             FROM "producto_lotes" WHERE "id" = $1 FOR UPDATE`,
            d.loteId,
          );
          if (!l || l.producto_id !== a.productoId || l.almacen_id !== a.almacenId) {
            throw new BadRequestException(`El lote ${d.loteId} no es de este producto y almacén`);
          }
          toma = Math.min(toma, Number(l.cantidad_actual));
          if (toma <= EPS) continue;
          porciones.push({
            loteId: l.id, numeroLote: l.numero_lote, cantidad: toma, costo: d.costo,
            fechaCaducidad: fecha(l.fecha_caducidad), fechaIngreso: fecha(l.fecha_ingreso), proveedorId: l.proveedor_id ?? null,
          });
          await sacarDeLote(tx, l.id, toma);
        } else {
          porciones.push({ loteId: null, numeroLote: null, cantidad: toma, costo: d.costo, fechaCaducidad: null, fechaIngreso: null, proveedorId: null });
        }
        resta -= toma;
      }
    } else if (producto.aplicaLote) {
      const lotes = await tx.$queryRawUnsafe<any[]>(
        `SELECT "id", "numero_lote", "cantidad_actual", "costo_unitario", "fecha_caducidad", "fecha_ingreso", "proveedor_id"
         FROM "producto_lotes"
         WHERE "producto_id" = $1 AND "almacen_id" = $2 AND "estatus" = 'DISPONIBLE' AND "cantidad_actual" > 0
         ORDER BY "fecha_caducidad" ASC NULLS LAST, "fecha_ingreso" ASC, "id" ASC FOR UPDATE`,
        a.productoId, a.almacenId,
      );
      for (const l of lotes) {
        if (resta <= EPS) break;
        const toma = Math.min(resta, Number(l.cantidad_actual));
        if (toma <= EPS) continue;
        const costo = Number(l.costo_unitario) > 0 ? Number(l.costo_unitario) : costoBase;
        porciones.push({
          loteId: l.id, numeroLote: l.numero_lote, cantidad: toma, costo,
          fechaCaducidad: fecha(l.fecha_caducidad), fechaIngreso: fecha(l.fecha_ingreso), proveedorId: l.proveedor_id ?? null,
        });
        await sacarDeLote(tx, l.id, toma);
        resta -= toma;
      }
    }
    // Existencia sin lote (datos viejos o productos que no manejan lote).
    if (resta > EPS) {
      porciones.push({ loteId: null, numeroLote: null, cantidad: resta, costo: costoBase, fechaCaducidad: null, fechaIngreso: null, proveedorId: null });
    }

    let antes = existencia;
    for (const p of porciones) {
      await tx.movimientoInventario.create({
        data: {
          productoId: a.productoId, almacenId: a.almacenId, loteId: p.loteId, tipoMovimiento: a.tipo,
          referenciaTipo: a.referenciaTipo ?? null, referenciaId: a.referenciaId ?? null,
          cantidad: p.cantidad, costoUnitario: p.costo, costoTotal: p.costo * p.cantidad,
          existenciaAntes: antes, existenciaDespues: antes - p.cantidad,
          usuarioId: a.usuarioId, observaciones: a.observaciones ?? null,
        },
      });
      antes -= p.cantidad;
    }
    await tx.$executeRawUnsafe(
      `UPDATE "inventario" SET "existencia_actual" = "existencia_actual" - $1, "updated_at" = ${AHORA_UTC} WHERE "producto_id" = $2 AND "almacen_id" = $3`,
      cantidad, a.productoId, a.almacenId,
    );
    return porciones;
  }

  /** Mete mercancía a un almacén; cada porción con número de lote vuelve a ese lote (o lo crea). */
  async entrada(tx: Tx, a: Base & { porciones: Porcion[] }): Promise<number> {
    const porciones = a.porciones.filter((p) => p.cantidad > EPS);
    const total = porciones.reduce((s, p) => s + p.cantidad, 0);
    if (total <= EPS) return 0;

    const costoRef = porciones.reduce((s, p) => s + p.costo * p.cantidad, 0) / total;
    await tx.inventario.upsert({
      where: { productoId_almacenId: { productoId: a.productoId, almacenId: a.almacenId } },
      create: { productoId: a.productoId, almacenId: a.almacenId, existenciaActual: 0, ultimoCosto: costoRef, costoPromedio: costoRef },
      update: {},
    });
    const [inv] = await tx.$queryRawUnsafe<any[]>(
      `SELECT * FROM "inventario" WHERE "producto_id" = $1 AND "almacen_id" = $2 FOR UPDATE`,
      a.productoId, a.almacenId,
    );
    let antes = Number(inv.existencia_actual);

    for (const p of porciones) {
      let loteId: number | null = null;
      if (p.numeroLote) {
        const caducidad = p.fechaCaducidad ? new Date(p.fechaCaducidad) : null;
        await liberarNumeroDeLote(tx, { productoId: a.productoId, almacenId: a.almacenId, numeroLote: p.numeroLote }, caducidad);
        const llave = { productoId_almacenId_numeroLote: { productoId: a.productoId, almacenId: a.almacenId, numeroLote: p.numeroLote } };
        const previo = await tx.productoLote.findUnique({ where: llave, select: { cantidadActual: true, fechaCaducidad: true } });
        const lote = await tx.productoLote.upsert({
          where: llave,
          create: {
            productoId: a.productoId, almacenId: a.almacenId, numeroLote: p.numeroLote, proveedorId: p.proveedorId,
            fechaIngreso: p.fechaIngreso ? new Date(p.fechaIngreso) : new Date(),
            fechaCaducidad: caducidad,
            cantidadInicial: p.cantidad, cantidadActual: p.cantidad, costoUnitario: p.costo, estatus: 'DISPONIBLE',
          },
          update: {
            cantidadActual: { increment: p.cantidad }, estatus: 'DISPONIBLE',
            fechaCaducidad: caducidadAlUnir(previo && { cantidad: Number(previo.cantidadActual), fechaCaducidad: previo.fechaCaducidad }, caducidad),
          },
        });
        loteId = lote.id;
      }
      await tx.movimientoInventario.create({
        data: {
          productoId: a.productoId, almacenId: a.almacenId, loteId, tipoMovimiento: a.tipo,
          referenciaTipo: a.referenciaTipo ?? null, referenciaId: a.referenciaId ?? null,
          cantidad: p.cantidad, costoUnitario: p.costo, costoTotal: p.costo * p.cantidad,
          existenciaAntes: antes, existenciaDespues: antes + p.cantidad,
          usuarioId: a.usuarioId, observaciones: a.observaciones ?? null,
        },
      });
      antes += p.cantidad;
    }
    await tx.$executeRawUnsafe(
      `UPDATE "inventario" SET "existencia_actual" = "existencia_actual" + $1, "updated_at" = ${AHORA_UTC} WHERE "producto_id" = $2 AND "almacen_id" = $3`,
      total, a.productoId, a.almacenId,
    );
    return total;
  }

  /** Pasa mercancía de un almacén a otro con sus lotes. Devuelve lo que se movió. */
  async traspasar(
    tx: Tx,
    a: Omit<Base, 'almacenId' | 'tipo'> & { origenId: number; destinoId: number; cantidad: number; parcial?: boolean },
  ): Promise<Porcion[]> {
    if (a.origenId === a.destinoId) throw new BadRequestException('Los almacenes deben ser diferentes');
    const comun = { productoId: a.productoId, referenciaTipo: a.referenciaTipo, referenciaId: a.referenciaId, usuarioId: a.usuarioId, observaciones: a.observaciones };
    const porciones = await this.salida(tx, { ...comun, almacenId: a.origenId, tipo: 'TRASPASO_SALIDA', cantidad: a.cantidad, parcial: a.parcial });
    await this.entrada(tx, { ...comun, almacenId: a.destinoId, tipo: 'TRASPASO_ENTRADA', porciones });
    return porciones;
  }
}

/**
 * Siguiente folio PREFIJO-AAAAMM-000001 de una tabla con columna `folio`. En el servidor
 * de una tienda (ERP_MODO=TIENDA) lleva delante "S{sucursal}-" para no chocar con los
 * folios del principal cuando se suben.
 */
export async function siguienteFolio(delegate: { findFirst: (args: any) => Promise<{ folio: string } | null> }, prefijo: string) {
  const hoy = new Date();
  const base = `${prefijoFolio()}${prefijo}-${hoy.getFullYear()}${String(hoy.getMonth() + 1).padStart(2, '0')}-`;
  const last = await delegate.findFirst({ where: { folio: { startsWith: base } }, orderBy: { id: 'desc' }, select: { folio: true } });
  const n = Math.max(last ? parseInt(last.folio.slice(base.length), 10) + 1 : 1, pisoFolio(base) + 1);
  return base + String(n).padStart(6, '0');
}

/** Fecha de negocio (AAAA-MM-DD) en la zona de la tienda, no en UTC. */
export function hoyNegocio(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: process.env.TZ_NEGOCIO || 'America/Chihuahua' });
}
