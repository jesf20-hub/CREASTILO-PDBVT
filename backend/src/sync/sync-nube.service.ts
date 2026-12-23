import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { enRango, esTienda, rangoIds } from './modo';
import {
  Cursor, LOTE_BAJADA, LOTE_SUBIDA, TABLAS_BAJADA, TablaSubida, cursorDe, despuesDe, sinCampos, soloColumnas,
} from './tablas';
import { conSaldoFuera, saldoEfectivo } from './credito-compartido';
import { p } from '../common/utils/fechas';

/** Tablas a las que sube la tienda con sus propios ids. */
const MODELOS_SUBIDA = ['cliente', 'productoLote', 'venta', 'ventaDetalle', 'ventaPago', 'ventaDetalleComponente', 'movimientoInventario', 'merma', 'corteCaja', 'cuentaCobrar', 'cuentaCobrarAbono'];

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Minutos sin contacto para decir "con retraso" y "sin conexión". */
const RETRASO_MIN = 5;
const SIN_CONEXION_MIN = 60;

export type EstadoTienda = 'SIN_CONFIGURAR' | 'DESACTIVADA' | 'AL_DIA' | 'CON_RETRASO' | 'SIN_CONEXION' | 'CON_ERROR';

export function estadoTienda(s: { activo: boolean; ultimoContacto: Date | null; ultimoError: string | null } | null, ahora = new Date()): EstadoTienda {
  if (!s) return 'SIN_CONFIGURAR';
  if (!s.activo) return 'DESACTIVADA';
  if (!s.ultimoContacto) return 'SIN_CONEXION';
  const min = (ahora.getTime() - new Date(s.ultimoContacto).getTime()) / 60000;
  if (min > SIN_CONEXION_MIN) return 'SIN_CONEXION';
  if (s.ultimoError) return 'CON_ERROR';
  return min > RETRASO_MIN ? 'CON_RETRASO' : 'AL_DIA';
}

/**
 * Lado del servidor principal (ERP_MODO=NUBE): entrega catálogos a cada tienda y recibe
 * lo que la tienda vendió y movió. Ver docs/vault/Decisiones/ADR-014-fase-4-avanzado.md
 */
@Injectable()
export class SyncNubeService {
  private readonly logger = new Logger(SyncNubeService.name);

  constructor(private readonly prisma: PrismaService) {}

  private get db(): any {
    return this.prisma as any;
  }

  // ─── Tokens y estado de las tiendas (pantalla del principal) ───────────────

  async tiendas() {
    const sucursales = await this.prisma.sucursal.findMany({
      orderBy: { id: 'asc' },
      select: { id: true, codigo: true, nombre: true, activo: true, sincronizacion: true },
    });
    const ahora = new Date();
    return sucursales.map((s) => {
      const sync = s.sincronizacion;
      return {
        sucursalId: s.id, codigo: s.codigo, nombre: s.nombre, sucursalActiva: s.activo,
        estado: estadoTienda(sync, ahora),
        configurada: !!sync,
        activo: sync?.activo ?? false,
        ultimoContacto: sync?.ultimoContacto ?? null,
        ultimaSubida: sync?.ultimaSubida ?? null,
        ultimaBajada: sync?.ultimaBajada ?? null,
        ultimoError: sync?.ultimoError ?? null,
        pendientes: sync?.pendientes ?? 0,
        version: sync?.version ?? null,
        rangoIds: rangoIds(s.id),
      };
    });
  }

  /** Genera (o cambia) el token de la tienda. Se muestra esta única vez. */
  async generarToken(sucursalId: number) {
    this.soloPrincipal();
    const sucursal = await this.prisma.sucursal.findUnique({ where: { id: sucursalId }, select: { id: true } });
    if (!sucursal) throw new NotFoundException('Sucursal no encontrada');
    rangoIds(sucursalId);
    const token = randomBytes(32).toString('base64url');
    await this.prisma.sucursalSync.upsert({
      where: { sucursalId },
      create: { sucursalId, tokenHash: hashToken(token) },
      update: { tokenHash: hashToken(token), activo: true, ultimoError: null },
    });
    return { sucursalId, token };
  }

  async desactivar(sucursalId: number) {
    const s = await this.prisma.sucursalSync.findUnique({ where: { sucursalId } });
    if (!s) throw new NotFoundException('Esa sucursal no tiene servidor de tienda');
    await this.prisma.sucursalSync.update({ where: { sucursalId }, data: { activo: false } });
    return { sucursalId, activo: false };
  }

  // ─── Lo que pide la tienda ─────────────────────────────────────────────────

  /** Valida X-Sucursal + X-Sync-Token; devuelve la sucursal de la tienda. */
  async autenticar(sucursalHeader: string | undefined, token: string | undefined): Promise<number> {
    this.soloPrincipal();
    const sucursalId = parseInt(sucursalHeader || '', 10);
    if (!Number.isInteger(sucursalId) || !token) throw new UnauthorizedException('Falta el token de la tienda');
    const s = await this.prisma.sucursalSync.findUnique({ where: { sucursalId } });
    const esperado = Buffer.from(s?.tokenHash ?? '0'.repeat(64), 'hex');
    const recibido = Buffer.from(hashToken(token), 'hex');
    const coincide = esperado.length === recibido.length && timingSafeEqual(esperado, recibido);
    if (!s || !coincide) throw new UnauthorizedException('Token de tienda inválido');
    if (!s.activo) throw new ForbiddenException('La sincronización de esta tienda está desactivada');
    await this.prisma.sucursalSync.update({ where: { sucursalId }, data: { ultimoContacto: new Date() } });
    return sucursalId;
  }

  private async almacenesDe(sucursalId: number): Promise<number[]> {
    const a = await this.prisma.almacen.findMany({ where: { sucursalId }, select: { id: true } });
    return a.map((x) => x.id);
  }

  /**
   * Catálogos cambiados después de los cursores de la tienda. `inicial` además manda los
   * lotes y existencias que el principal tiene en los almacenes de la tienda: de ahí
   * arranca la tienda; después ella es la dueña de su inventario.
   */
  async bajar(sucursalId: number, cursores: Record<string, Cursor | null> = {}, inicial = false) {
    const tablas: { nombre: string; filas: any[]; cursor: Cursor | null; mas: boolean; vigentes?: number[] }[] = [];
    for (const t of TABLAS_BAJADA) {
      const delegate = this.db[t.modelo];
      if (!t.porFecha) {
        const filas = (await delegate.findMany({ orderBy: { id: 'asc' } })).map((f: any) => sinCampos(f, t.omitir));
        tablas.push({ nombre: t.nombre, filas, cursor: null, mas: false });
        continue;
      }
      const previo = cursores?.[t.nombre] ?? null;
      const leidas = await delegate.findMany({
        where: despuesDe(previo), orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }], take: LOTE_BAJADA + 1,
      });
      const mas = leidas.length > LOTE_BAJADA;
      let filas = leidas.slice(0, LOTE_BAJADA).map((f: any) => sinCampos(f, t.omitir));
      // Lo que el cliente debe en el principal y en las otras tiendas (ADR-019).
      if (t.nombre === 'clientes' && filas.length) filas = await conSaldoFuera(this.prisma, sucursalId, filas);
      const cursor = filas.length ? cursorDe(filas[filas.length - 1]) : previo;
      const fila: (typeof tablas)[number] = { nombre: t.nombre, filas, cursor, mas };
      if (t.espejo && !mas) fila.vigentes = (await delegate.findMany({ select: { id: true } })).map((x: any) => x.id);
      tablas.push(fila);
    }

    let arranque: { lotes: any[]; inventario: any[]; maximos: Record<string, number>; folios: Record<string, number> } | null = null;
    if (inicial) {
      const almacenes = await this.almacenesDe(sucursalId);
      arranque = {
        lotes: await this.prisma.productoLote.findMany({ where: { almacenId: { in: almacenes } }, orderBy: { id: 'asc' } }),
        inventario: await this.prisma.inventario.findMany({ where: { almacenId: { in: almacenes } }, orderBy: { id: 'asc' } }),
        ...(await this.recuperacion(sucursalId)),
      };
    }
    await this.prisma.sucursalSync.update({ where: { sucursalId }, data: { ultimaBajada: new Date() } });
    return { servidor: new Date().toISOString(), tablas, arranque };
  }

  /**
   * Lo que el principal ya tiene de esta tienda: el id más alto de cada tabla en su
   * rango y el último consecutivo de cada base de folio. Si la base de la tienda se
   * reinstaló, con esto sus ids y folios siguen adelante en vez de repetirse (repetir un
   * id pisaría una venta vieja en el principal).
   */
  async recuperacion(sucursalId: number) {
    const { desde, hasta } = rangoIds(sucursalId);
    const maximos: Record<string, number> = {};
    for (const modelo of MODELOS_SUBIDA) {
      const tabla = Prisma.dmmf.datamodel.models.find((m) => m.name.toLowerCase() === modelo.toLowerCase())?.dbName;
      const r = await this.db[modelo].aggregate({ _max: { id: true }, where: { id: { gte: desde, lt: hasta } } });
      if (tabla && r._max.id) maximos[tabla] = r._max.id;
    }
    const filas: { base: string; n: number }[] = await this.prisma.$queryRaw`
      SELECT substring(folio from '^(.*-)[0-9]+$') AS base, MAX(CAST(substring(folio from '([0-9]+)$') AS int))::int AS n
      FROM (
        SELECT id, folio FROM ventas
        UNION ALL
        SELECT id, folio FROM mermas
      ) f WHERE id >= ${desde} AND id < ${hasta} GROUP BY 1`;
    const folios = Object.fromEntries(filas.filter((f) => f.base).map((f) => [f.base, Number(f.n)]));
    return { maximos, folios };
  }

  /**
   * Guarda lo que subió la tienda. Cada fila conserva el id de la tienda (cae en su
   * rango) y se revisa que sea de su sucursal o de sus almacenes. Repetir un envío no
   * duplica nada: todo es upsert o "crear si no existe".
   */
  async subir(sucursalId: number, tabla: TablaSubida, filasCrudas: unknown[]) {
    if (!Array.isArray(filasCrudas) || filasCrudas.length > LOTE_SUBIDA) {
      throw new BadRequestException(`Se esperan hasta ${LOTE_SUBIDA} filas`);
    }
    const almacenes = new Set(await this.almacenesDe(sucursalId));
    const rango = (id: number, que: string) => {
      if (!enRango(id, sucursalId)) throw new BadRequestException(`${que} ${id} no está en el rango de ids de la sucursal ${sucursalId}`);
    };
    const almacen = (id: number, que: string) => {
      if (!almacenes.has(id)) throw new BadRequestException(`${que}: el almacén ${id} no es de la sucursal ${sucursalId}`);
    };
    const leer = (modelo: string, f: unknown) => {
      try {
        return soloColumnas(modelo, f);
      } catch (e: any) {
        throw new BadRequestException(e.message);
      }
    };

    try {
      const n = await this.prisma.$transaction(async (tx) => {
        const db = tx as any;
        let total = 0;
        for (const cruda of filasCrudas) {
          total++;
          if (tabla === 'clientes') {
            // updatedAt lo pone el principal: así el cliente baja a las demás tiendas aunque
            // el reloj de esta tienda vaya atrasado.
            const f = sinCampos(leer('cliente', cruda), ['saldoActual', 'saldoVencido', 'updatedAt']);
            rango(f.id, 'Cliente');
            await db.cliente.upsert({ where: { id: f.id }, create: f, update: sinCampos(f, ['id', 'createdAt']) });
          } else if (tabla === 'lotes') {
            const f = leer('productoLote', cruda);
            almacen(f.almacenId, `Lote ${f.id}`);
            await db.productoLote.upsert({ where: { id: f.id }, create: f, update: sinCampos(f, ['id']) });
          } else if (tabla === 'ventas') {
            await this.guardarVenta(db, sucursalId, cruda, rango, leer);
          } else if (tabla === 'cuentasCobrar') {
            await this.guardarCuenta(db, sucursalId, cruda, rango, leer);
          } else if (tabla === 'movimientos') {
            const f = leer('movimientoInventario', cruda);
            rango(f.id, 'Movimiento');
            almacen(f.almacenId, `Movimiento ${f.id}`);
            await db.movimientoInventario.createMany({ data: [f], skipDuplicates: true });
          } else if (tabla === 'mermas') {
            // Upsert: una merma que ya subió puede cancelarse después en la tienda (ADR-016).
            const f = leer('merma', cruda);
            rango(f.id, 'Merma');
            almacen(f.almacenId, `Merma ${f.id}`);
            await db.merma.upsert({ where: { id: f.id }, create: f, update: sinCampos(f, ['id', 'folio']) });
          } else if (tabla === 'inventario') {
            const f = sinCampos(leer('inventario', cruda), ['id']);
            almacen(f.almacenId, 'Existencia');
            await db.inventario.upsert({
              where: { productoId_almacenId: { productoId: f.productoId, almacenId: f.almacenId } },
              create: f, update: sinCampos(f, ['createdAt', 'productoId', 'almacenId']),
            });
          } else if (tabla === 'cortes') {
            const f = leer('corteCaja', cruda);
            rango(f.id, 'Corte');
            if (f.sucursalId !== sucursalId) throw new BadRequestException(`Corte ${f.id} de otra sucursal`);
            await db.corteCaja.upsert({ where: { id: f.id }, create: f, update: sinCampos(f, ['id']) });
          } else {
            throw new BadRequestException(`Tabla desconocida: ${tabla}`);
          }
        }
        return total;
      }, { timeout: 120_000, maxWait: 10_000 });

      await this.prisma.sucursalSync.update({ where: { sucursalId }, data: { ultimaSubida: new Date(), ultimoError: null } });
      return { tabla, recibidas: n };
    } catch (e: any) {
      const mensaje = e instanceof BadRequestException ? e.message : `No se pudo guardar ${tabla}: ${String(e?.message ?? e).split('\n').filter(Boolean).pop()}`;
      this.logger.warn(`Sucursal ${sucursalId}, ${tabla}: ${e?.message ?? e}`);
      await this.prisma.sucursalSync.update({ where: { sucursalId }, data: { ultimoError: mensaje.slice(0, 1000) } });
      if (e instanceof BadRequestException) throw e;
      throw new BadRequestException(mensaje);
    }
  }

  private async guardarVenta(db: any, sucursalId: number, cruda: any, rango: (id: number, q: string) => void, leer: (m: string, f: unknown) => any) {
    const v = leer('venta', cruda);
    rango(v.id, 'Venta');
    if (v.sucursalId !== sucursalId) throw new BadRequestException(`Venta ${v.id} de otra sucursal`);
    // La cotización vive en la tienda; en el principal la venta queda sin ella.
    v.cotizacionId = null;
    const detalles = Array.isArray(cruda?.detalles) ? cruda.detalles : [];
    const pagos = Array.isArray(cruda?.pagos) ? cruda.pagos : [];

    await db.venta.upsert({ where: { id: v.id }, create: v, update: sinCampos(v, ['id', 'folio', 'createdAt']) });
    for (const d of detalles) {
      const det = leer('ventaDetalle', d);
      rango(det.id, 'Renglón de venta');
      if (det.ventaId !== v.id) throw new BadRequestException(`Renglón ${det.id} de otra venta`);
      await db.ventaDetalle.createMany({ data: [det], skipDuplicates: true });
      for (const c of Array.isArray(d?.componentes) ? d.componentes : []) {
        const comp = leer('ventaDetalleComponente', c);
        rango(comp.id, 'Componente vendido');
        if (comp.ventaDetalleId !== det.id) throw new BadRequestException(`Componente ${comp.id} de otro renglón`);
        await db.ventaDetalleComponente.createMany({ data: [comp], skipDuplicates: true });
      }
    }
    for (const p of pagos) {
      const pago = leer('ventaPago', p);
      rango(pago.id, 'Pago');
      if (pago.ventaId !== v.id) throw new BadRequestException(`Pago ${pago.id} de otra venta`);
      await db.ventaPago.createMany({ data: [pago], skipDuplicates: true });
    }
  }

  /**
   * Cuenta por cobrar de la tienda, con sus abonos. El saldo del cliente en el principal se
   * mueve sólo por la diferencia con lo que ya tenía de esa cuenta: repetir el envío no
   * cambia nada, y un abono o una devolución en la tienda baja lo justo (ADR-019).
   */
  private async guardarCuenta(db: any, sucursalId: number, cruda: any, rango: (id: number, q: string) => void, leer: (m: string, f: unknown) => any) {
    const f = leer('cuentaCobrar', cruda);
    rango(f.id, 'Cuenta por cobrar');
    const venta = await db.venta.findUnique({ where: { id: f.ventaId }, select: { sucursalId: true } });
    if (!venta || venta.sucursalId !== sucursalId) throw new BadRequestException(`Cuenta por cobrar ${f.id} de una venta de otra sucursal`);
    const abonos = (Array.isArray(cruda?.abonos) ? cruda.abonos : []).map((a: unknown) => {
      const ab = leer('cuentaCobrarAbono', a);
      rango(ab.id, 'Abono');
      if (ab.cuentaId !== f.id) throw new BadRequestException(`Abono ${ab.id} de otra cuenta`);
      return ab;
    });
    const [previa] = await db.$queryRawUnsafe(
      `SELECT "cliente_id" AS "clienteId", "saldo_pendiente" AS "saldoPendiente", "estatus" FROM "cuentas_cobrar" WHERE "id" = $1 FOR UPDATE`,
      f.id,
    );
    await db.cuentaCobrar.upsert({ where: { id: f.id }, create: f, update: sinCampos(f, ['id', 'createdAt']) });
    for (const ab of abonos) await db.cuentaCobrarAbono.createMany({ data: [ab], skipDuplicates: true });
    const cambios = new Map<number, number>();
    const mover = (clienteId: number, centavos: number) => cambios.set(clienteId, (cambios.get(clienteId) ?? 0) + centavos);
    if (previa) mover(previa.clienteId, -saldoEfectivo(previa));
    mover(f.clienteId, saldoEfectivo(f));
    for (const [clienteId, centavos] of cambios) {
      if (centavos) await db.cliente.update({ where: { id: clienteId }, data: { saldoActual: { increment: p(centavos) } } });
    }
  }

  /** La tienda avisa cuánto le queda por subir y si algo le falló. */
  async latido(sucursalId: number, datos: { pendientes?: number; error?: string | null; version?: string | null }) {
    await this.prisma.sucursalSync.update({
      where: { sucursalId },
      data: {
        pendientes: Math.max(0, Math.trunc(Number(datos.pendientes) || 0)),
        ultimoError: datos.error ? String(datos.error).slice(0, 1000) : null,
        version: datos.version ? String(datos.version).slice(0, 30) : null,
      },
    });
    return { ok: true };
  }

  private soloPrincipal() {
    if (esTienda()) throw new ForbiddenException('Este servidor es de una tienda; las tiendas se sincronizan con el principal');
  }
}
