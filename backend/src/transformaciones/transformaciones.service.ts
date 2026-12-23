import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { InventarioLotesService, Porcion, siguienteFolio } from '../common/services/inventario-lotes.service';
import { diaDeColumna, hoy, inicioDelDia, sumarDias } from '../common/utils/fechas';
import { CancelarTransformacionDto, CrearTransformacionDto } from './transformaciones.dto';
import { AHORA_UTC, sacarDeLote } from '../common/utils/lotes-sql';

const EPS = 0.00001;
const r2 = (n: number) => Math.round(n * 100) / 100;
const r4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Transformaciones (Fase 4, ADR-014, del TransformationService del CRM): partir un bulto
 * en kilos, reempacar, seleccionar o armar un producto con otros.
 *
 * Las entradas salen por PEPS y su costo real se junta; ese costo se reparte entre las
 * salidas, que entran como lote nuevo. La merma no se descuenta aparte: lo que se perdió
 * simplemente no sale, así el mismo dinero queda en menos kilos y el costo sube.
 */
@Injectable()
export class TransformacionesService {
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
    private lotes: InventarioLotesService,
  ) {}

  /**
   * Parte del costo de cada salida. Si alguna trae participación, mandan las
   * participaciones (la primera vale más que la segunda); si no, por cantidad. La última
   * se lleva el redondeo para que el total cuadre al centavo.
   */
  static repartir(costo: number, salidas: { cantidad: number; participacion?: number | null }[]) {
    const explicitas = salidas.some((s) => (s.participacion ?? 0) > 0);
    const pesos = salidas.map((s) => (explicitas ? Number(s.participacion ?? 0) : s.cantidad));
    const total = pesos.reduce((a, b) => a + b, 0);
    if (total <= 0) throw new BadRequestException('El reparto de costo debe sumar más de cero');
    let asignado = 0;
    return pesos.map((w, i) => {
      const participacion = w / total;
      const parte = i === pesos.length - 1 ? r2(costo - asignado) : r2(costo * participacion);
      asignado += parte;
      return { participacion: Math.round(participacion * 1e6) / 1e6, costo: parte };
    });
  }

  async findAll(
    query: { desde?: string; hasta?: string; almacenId?: string; estatus?: string; productoId?: string; page?: string | number; limit?: string | number },
    tenantId?: number | null,
  ) {
    const page = Number(query.page) || 1;
    const limit = Math.min(Number(query.limit) || 20, 100);
    const where: Prisma.TransformacionWhereInput = {};
    if (query.desde || query.hasta) {
      where.fecha = {
        ...(query.desde ? { gte: inicioDelDia(query.desde) } : {}),
        ...(query.hasta ? { lt: inicioDelDia(sumarDias(query.hasta, 1)) } : {}),
      };
    }
    if (query.estatus) where.estatus = query.estatus;
    if (query.productoId) where.renglones = { some: { productoId: Number(query.productoId) } };
    const ids = await this.tenantScope.getAlmacenIdsForTenant(tenantId);
    if (query.almacenId) {
      const a = Number(query.almacenId);
      where.almacenId = ids === null || ids.includes(a) ? a : -1;
    } else if (ids !== null) {
      where.almacenId = { in: ids };
    }
    const [data, total] = await Promise.all([
      this.prisma.transformacion.findMany({
        where, orderBy: { id: 'desc' }, skip: (page - 1) * limit, take: limit, include: this.incluir(),
      }),
      this.prisma.transformacion.count({ where }),
    ]);
    return { data: data.map((t) => this.resumen(t)), total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: number, tenantId?: number | null) {
    const t = await this.prisma.transformacion.findUnique({ where: { id }, include: this.incluir() });
    if (!t) throw new NotFoundException('Transformación no encontrada');
    await this.asegurarAlcance(t.almacenId, tenantId);
    return this.resumen(t);
  }

  async create(dto: CrearTransformacionDto, userId: number, tenantId?: number | null) {
    await this.asegurarAlcance(dto.almacenId, tenantId);
    const idsEntrada = dto.entradas.map((e) => e.productoId);
    const idsSalida = dto.salidas.map((s) => s.productoId);
    if (new Set(idsEntrada).size !== idsEntrada.length) throw new BadRequestException('Un producto de entrada viene repetido');
    if (new Set(idsSalida).size !== idsSalida.length) throw new BadRequestException('Un producto de salida viene repetido');
    if (idsEntrada.some((id) => idsSalida.includes(id))) throw new BadRequestException('Un producto no puede entrar y salir a la vez');
    // Valida el reparto antes de mover mercancía.
    TransformacionesService.repartir(0, dto.salidas);

    const productos = await this.prisma.producto.findMany({
      where: { id: { in: [...idsEntrada, ...idsSalida] } },
      select: { id: true, descripcionCorta: true, esCompuesto: true, aplicaLote: true, unidadMedidaId: true, estatus: true },
    });
    const prod = new Map(productos.map((p) => [p.id, p]));
    for (const id of [...idsEntrada, ...idsSalida]) {
      const p = prod.get(id);
      if (!p) throw new BadRequestException(`Producto ${id} no encontrado`);
      if (p.esCompuesto) throw new BadRequestException(`"${p.descripcionCorta}" es un paquete: no lleva existencia propia`);
    }
    const almacen = await this.prisma.almacen.findUnique({ where: { id: dto.almacenId } });
    if (!almacen?.activo) throw new BadRequestException('Almacén no válido');

    return this.prisma.$transaction(async (tx) => {
      const t = await tx.transformacion.create({
        data: { folio: await siguienteFolio(tx.transformacion, 'TR'), almacenId: dto.almacenId, notas: dto.notas?.trim() || null, usuarioId: userId },
      });
      const comun = { almacenId: dto.almacenId, referenciaTipo: 'TRANSFORMACION' as const, referenciaId: t.id, usuarioId: userId };

      let costoEntrada = 0;
      let caducaPrimero: string | null = null;
      for (const e of dto.entradas) {
        const porciones = await this.lotes.salida(tx, {
          ...comun, productoId: e.productoId, cantidad: e.cantidad, tipo: 'TRANSFORMACION_SALIDA',
          observaciones: `Transformación ${t.folio}`,
        });
        for (const p of porciones) {
          costoEntrada += p.costo * p.cantidad;
          if (p.fechaCaducidad && (!caducaPrimero || p.fechaCaducidad < caducaPrimero)) caducaPrimero = p.fechaCaducidad;
          await tx.transformacionRenglon.create({
            data: {
              transformacionId: t.id, direccion: 'ENTRADA', productoId: e.productoId, loteId: p.loteId,
              cantidad: p.cantidad, costoUnitario: p.costo, costoTotal: r4(p.costo * p.cantidad),
            },
          });
        }
      }
      costoEntrada = r2(costoEntrada);

      const partes = TransformacionesService.repartir(costoEntrada, dto.salidas);
      for (const [i, s] of dto.salidas.entries()) {
        const p = prod.get(s.productoId)!;
        const costoUnitario = r4(partes[i].costo / s.cantidad);
        // Lo producido caduca cuando se indique o, por omisión, cuando caducaba lo primero que entró.
        const caducidad = p.aplicaLote ? (s.fechaCaducidad?.slice(0, 10) ?? caducaPrimero) : null;
        const numeroLote = p.aplicaLote ? t.folio : null;

        const [inv] = await tx.$queryRawUnsafe<any[]>(
          `SELECT "existencia_actual", "costo_promedio" FROM "inventario" WHERE "producto_id" = $1 AND "almacen_id" = $2`,
          s.productoId, dto.almacenId,
        );
        const exAntes = Math.max(0, Number(inv?.existencia_actual ?? 0));
        const cpAntes = Number(inv?.costo_promedio ?? 0);

        await this.lotes.entrada(tx, {
          ...comun, productoId: s.productoId, tipo: 'TRANSFORMACION_ENTRADA', observaciones: `Transformación ${t.folio}`,
          porciones: [{ loteId: null, numeroLote, cantidad: s.cantidad, costo: costoUnitario, fechaCaducidad: caducidad, fechaIngreso: hoy(), proveedorId: null }],
        });
        const promedio = exAntes > EPS ? (exAntes * cpAntes + s.cantidad * costoUnitario) / (exAntes + s.cantidad) : costoUnitario;
        await tx.inventario.update({
          where: { productoId_almacenId: { productoId: s.productoId, almacenId: dto.almacenId } },
          data: { ultimoCosto: costoUnitario, costoPromedio: r4(promedio) },
        });
        const lote = numeroLote
          ? await tx.productoLote.findUnique({
              where: { productoId_almacenId_numeroLote: { productoId: s.productoId, almacenId: dto.almacenId, numeroLote } },
              select: { id: true },
            })
          : null;
        await tx.transformacionRenglon.create({
          data: {
            transformacionId: t.id, direccion: 'SALIDA', productoId: s.productoId, loteId: lote?.id ?? null,
            cantidad: s.cantidad, costoUnitario, costoTotal: partes[i].costo, participacion: partes[i].participacion,
            fechaCaducidad: caducidad ? new Date(caducidad + 'T00:00:00Z') : null,
          },
        });
      }

      // Merma sólo si todo va en la misma unidad (25 kg de entrada contra 24.5 kg de salida).
      const unidades = new Set(productos.map((p) => p.unidadMedidaId));
      const merma = unidades.size === 1
        ? Math.max(0, r4(dto.entradas.reduce((a, e) => a + e.cantidad, 0) - dto.salidas.reduce((a, s) => a + s.cantidad, 0)))
        : null;
      await tx.transformacion.update({ where: { id: t.id }, data: { costoEntrada, merma } });
      return this.resumen(await tx.transformacion.findUnique({ where: { id: t.id }, include: this.incluir() }));
    }, { timeout: 30000 });
  }

  /**
   * Saca lo producido de su lote y regresa las entradas a los lotes de donde salieron.
   * Se niega si ya se movió algo de lo producido: forzarlo inventaría existencia.
   */
  async cancelar(id: number, dto: CancelarTransformacionDto, userId: number, tenantId?: number | null) {
    const razon = dto.motivo?.trim();
    if (!razon) throw new BadRequestException('Indica el motivo');
    return this.prisma.$transaction(async (tx) => {
      const t = await tx.transformacion.findUnique({
        where: { id },
        include: { renglones: { include: { lote: true, producto: { select: { descripcionCorta: true } } }, orderBy: { id: 'asc' } } },
      });
      if (!t) throw new NotFoundException('Transformación no encontrada');
      await this.asegurarAlcance(t.almacenId, tenantId);
      if (t.estatus === 'CANCELADA') throw new BadRequestException('Esta transformación ya está cancelada');
      const nota = `Cancelación de transformación ${t.folio}: ${razon}`;

      for (const r of t.renglones.filter((x) => x.direccion === 'SALIDA')) {
        const cant = Number(r.cantidad);
        const [inv] = await tx.$queryRawUnsafe<any[]>(
          `SELECT "existencia_actual" FROM "inventario" WHERE "producto_id" = $1 AND "almacen_id" = $2 FOR UPDATE`,
          r.productoId, t.almacenId,
        );
        const existencia = Number(inv?.existencia_actual ?? 0);
        if (r.loteId) {
          const [lote] = await tx.$queryRawUnsafe<any[]>(`SELECT "cantidad_actual", "numero_lote" FROM "producto_lotes" WHERE "id" = $1 FOR UPDATE`, r.loteId);
          if (!lote || Number(lote.cantidad_actual) < cant - 0.001) {
            throw new BadRequestException(`No se puede cancelar: ya se movió mercancía del lote ${lote?.numero_lote ?? r.loteId} de "${r.producto.descripcionCorta}"`);
          }
          await sacarDeLote(tx, r.loteId, cant);
        }
        if (existencia < cant - 0.001) {
          throw new BadRequestException(`No se puede cancelar: ya no hay ${cant} de "${r.producto.descripcionCorta}" (quedan ${existencia})`);
        }
        await tx.$executeRawUnsafe(
          `UPDATE "inventario" SET "existencia_actual" = "existencia_actual" - $1, "updated_at" = ${AHORA_UTC} WHERE "producto_id" = $2 AND "almacen_id" = $3`,
          cant, r.productoId, t.almacenId,
        );
        await tx.movimientoInventario.create({
          data: {
            productoId: r.productoId, almacenId: t.almacenId, loteId: r.loteId, tipoMovimiento: 'TRANSFORMACION_SALIDA',
            referenciaTipo: 'TRANSFORMACION', referenciaId: t.id, cantidad: cant,
            costoUnitario: r.costoUnitario, costoTotal: r.costoTotal,
            existenciaAntes: existencia, existenciaDespues: existencia - cant, usuarioId: userId, observaciones: nota,
          },
        });
      }

      const porProducto = new Map<number, Porcion[]>();
      for (const r of t.renglones.filter((x) => x.direccion === 'ENTRADA')) {
        const lista = porProducto.get(r.productoId) ?? [];
        lista.push({
          loteId: r.loteId, numeroLote: r.lote?.numeroLote ?? null, cantidad: Number(r.cantidad), costo: Number(r.costoUnitario),
          fechaCaducidad: r.lote?.fechaCaducidad ? diaDeColumna(r.lote.fechaCaducidad) : null,
          fechaIngreso: r.lote?.fechaIngreso ? diaDeColumna(r.lote.fechaIngreso) : null,
          proveedorId: r.lote?.proveedorId ?? null,
        });
        porProducto.set(r.productoId, lista);
      }
      for (const [productoId, porciones] of porProducto) {
        await this.lotes.entrada(tx, {
          productoId, almacenId: t.almacenId, tipo: 'TRANSFORMACION_ENTRADA', porciones,
          referenciaTipo: 'TRANSFORMACION', referenciaId: t.id, usuarioId: userId, observaciones: nota,
        });
      }
      await tx.transformacion.update({
        where: { id },
        data: { estatus: 'CANCELADA', canceladaPorId: userId, canceladaAt: new Date(), motivoCancelacion: razon },
      });
      return this.resumen(await tx.transformacion.findUnique({ where: { id }, include: this.incluir() }));
    }, { timeout: 30000 });
  }

  private incluir() {
    return {
      almacen: { select: { id: true, nombre: true } },
      usuario: { select: { id: true, nombre: true, apellidos: true } },
      renglones: {
        orderBy: { id: 'asc' as const },
        include: {
          producto: { select: { id: true, codigoInterno: true, descripcionCorta: true, unidadMedida: { select: { abreviacion: true } } } },
          lote: { select: { id: true, numeroLote: true } },
        },
      },
    };
  }

  /** Junta las entradas por producto (en la base van por lote) y calcula costos por unidad. */
  private resumen(t: any) {
    const entradas = new Map<number, any>();
    for (const r of t.renglones.filter((x: any) => x.direccion === 'ENTRADA')) {
      const e = entradas.get(r.productoId) ?? { producto: r.producto, cantidad: 0, costoTotal: 0, lotes: [] as string[] };
      e.cantidad = r4(e.cantidad + Number(r.cantidad));
      e.costoTotal = r4(e.costoTotal + Number(r.costoTotal));
      if (r.lote?.numeroLote) e.lotes.push(r.lote.numeroLote);
      entradas.set(r.productoId, e);
    }
    const salidas = t.renglones.filter((x: any) => x.direccion === 'SALIDA').map((r: any) => ({
      producto: r.producto, cantidad: Number(r.cantidad), costoUnitario: Number(r.costoUnitario), costoTotal: Number(r.costoTotal),
      participacion: r.participacion != null ? Number(r.participacion) : null, lote: r.lote?.numeroLote ?? null,
      fechaCaducidad: r.fechaCaducidad ? diaDeColumna(r.fechaCaducidad) : null,
    }));
    const { renglones, ...resto } = t;
    return {
      ...resto,
      costoEntrada: Number(t.costoEntrada),
      merma: t.merma != null ? Number(t.merma) : null,
      entradas: [...entradas.values()].map((e) => ({ ...e, costoUnitario: e.cantidad > 0 ? r4(e.costoTotal / e.cantidad) : 0 })),
      salidas,
    };
  }

  private async asegurarAlcance(almacenId: number, tenantId?: number | null) {
    const ids = await this.tenantScope.getAlmacenIdsForTenant(tenantId);
    if (ids !== null && !ids.includes(almacenId)) throw new NotFoundException('Almacén no encontrado');
  }
}
