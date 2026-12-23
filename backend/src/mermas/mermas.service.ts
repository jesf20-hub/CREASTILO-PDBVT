import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { InventarioLotesService, Porcion, siguienteFolio } from '../common/services/inventario-lotes.service';
import { motivoPorCodigo, resolverMotivo } from '../motivos/resolver-motivo';
import { diaDeColumna, hoy } from '../common/utils/fechas';
import { enRango, esTienda } from '../sync/modo';
import { BajaLoteDto, CancelarMermaDto, CreateMermaDto } from './mermas.dto';

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Rango [desde, hasta] de fechas AAAA-MM-DD, con el día final completo. */
function rango(desde?: string, hasta?: string): Prisma.DateTimeFilter | undefined {
  if (!desde && !hasta) return undefined;
  const f: Prisma.DateTimeFilter = {};
  if (desde) f.gte = new Date(`${desde}T00:00:00`);
  if (hasta) f.lte = new Date(`${hasta}T23:59:59.999`);
  return f;
}

type Tx = Prisma.TransactionClient;

/** Una merma que nace de otra operación (devolución, lote caducado, faltante). */
export interface NuevaMerma {
  productoId: number;
  almacenId: number;
  cantidad: number;
  motivoId: number;
  notas?: string | null;
  usuarioId: number;
  /** Sacar de estos lotes y a este costo, en vez de PEPS. */
  deLotes?: { loteId: number | null; cantidad: number; costo: number }[];
  origenTipo?: 'DEVOLUCION' | 'LOTE' | 'TRASPASO' | 'RUTA' | null;
  origenId?: number | null;
}

/**
 * Motivo de un faltante (traspaso que llegó incompleto, camioneta que regresó con menos):
 * el elegido o, si no se eligió, "Faltante / robo" del catálogo (ADR-015).
 */
export async function motivoDeFaltante(db: Pick<Tx, 'motivo'>, motivoId?: number | null): Promise<number> {
  if (motivoId) return motivoId;
  const m = await motivoPorCodigo(db, 'MERMA', 'robo');
  if (!m) throw new BadRequestException('Indica el motivo del faltante: el motivo "Faltante / robo" no está activo en el catálogo');
  return m.id;
}

/**
 * Registra una merma dentro de la transacción de quien llama: folio, salida del
 * inventario (PEPS o de los lotes indicados) y su costo. La usan la pantalla de
 * mermas, las devoluciones no revendibles y la baja de lotes (Fase 5, ADR-015).
 */
export async function registrarMerma(tx: Tx, lotes: InventarioLotesService, m: NuevaMerma) {
  const almacen = await tx.almacen.findUnique({ where: { id: m.almacenId } });
  if (!almacen?.activo) throw new BadRequestException('Almacén no válido');
  const motivo = await resolverMotivo(tx, 'MERMA', m.motivoId, m.notas);

  const merma = await tx.merma.create({
    data: {
      folio: await siguienteFolio(tx.merma, 'MR'),
      productoId: m.productoId,
      almacenId: m.almacenId,
      cantidad: m.cantidad,
      motivoId: motivo.id!,
      notas: m.notas?.trim() || null,
      usuarioId: m.usuarioId,
      origenTipo: m.origenTipo ?? null,
      origenId: m.origenId ?? null,
    },
  });
  const porciones = await lotes.salida(tx, {
    productoId: m.productoId, almacenId: m.almacenId, cantidad: m.cantidad, tipo: 'MERMA',
    referenciaTipo: 'MERMA', referenciaId: merma.id, usuarioId: m.usuarioId,
    observaciones: `Merma ${merma.folio}: ${motivo.texto}`,
    deLotes: m.deLotes,
  });
  const costo = r2(porciones.reduce((s, p) => s + p.costo * p.cantidad, 0));
  return tx.merma.update({ where: { id: merma.id }, data: { costoTotal: costo } });
}

/**
 * Mermas con motivo y costo (Fase 2, del CRM Abarrotera).
 *
 * La merma sale por PEPS y guarda lo que costó. No se edita ni se borra: se
 * cancela, y eso regresa la mercancía a los mismos lotes de donde salió.
 */
@Injectable()
export class MermasService {
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
    private lotes: InventarioLotesService,
  ) {}

  async findAll(
    query: { desde?: string; hasta?: string; almacenId?: string; motivoId?: string; estatus?: string; page?: string | number; limit?: string | number },
    tenantId?: number | null,
  ) {
    const page = Number(query.page) || 1;
    const limit = Math.min(Number(query.limit) || 20, 100);
    const where = await this.filtro(query, tenantId);
    if (query.estatus) where.estatus = query.estatus;

    const [data, total] = await Promise.all([
      this.prisma.merma.findMany({
        where,
        orderBy: { fecha: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          producto: { select: { id: true, codigoInterno: true, descripcionCorta: true } },
          almacen: { select: { id: true, nombre: true } },
          usuario: { select: { id: true, nombre: true, apellidos: true } },
        },
      }),
      this.prisma.merma.count({ where }),
    ]);
    const motivos = await this.prisma.motivo.findMany({ where: { id: { in: [...new Set(data.map((m) => m.motivoId))] } } });
    return {
      data: data.map((m) => ({ ...m, motivo: motivos.find((x) => x.id === m.motivoId) ?? null })),
      total, page, limit, totalPages: Math.ceil(total / limit),
    };
  }

  async create(dto: CreateMermaDto, userId: number, tenantId?: number | null) {
    await this.asegurarAlcance(dto.almacenId, tenantId);
    return this.prisma.$transaction((tx) => registrarMerma(tx, this.lotes, { ...dto, usuarioId: userId }), { timeout: 30000 });
  }

  /**
   * Manda a merma lo que queda de un lote (Fase 5, ADR-015, como el CRM). Lo caducado que
   * sigue en existencia infla el inventario y su valor; quien ve la pantalla de lotes es
   * quien debe sacarlo. Sin motivo: Caducado si ya venció, Podrido si no. Sale de ese lote
   * exacto y a su costo; cancelar la merma lo regresa al mismo lote.
   */
  async bajaLote(loteId: number, dto: BajaLoteDto, userId: number, tenantId?: number | null) {
    const lote = await this.prisma.productoLote.findUnique({ where: { id: loteId } });
    if (!lote) throw new NotFoundException('Lote no encontrado');
    await this.asegurarAlcance(lote.almacenId, tenantId);
    const cantidad = Number(lote.cantidadActual);
    if (cantidad <= 0) throw new BadRequestException('El lote ya no tiene existencia');

    const vencido = !!lote.fechaCaducidad && diaDeColumna(lote.fechaCaducidad) < hoy();
    let motivoId = dto.motivoId;
    if (!motivoId) {
      const auto = await motivoPorCodigo(this.prisma, 'MERMA', vencido ? 'caducado' : 'podrido');
      if (!auto) throw new BadRequestException(`Indica el motivo: el motivo "${vencido ? 'caducado' : 'podrido'}" no está activo en el catálogo`);
      motivoId = auto.id;
    }

    return this.prisma.$transaction(async (tx) => {
      let costo = Number(lote.costoUnitario);
      if (!(costo > 0)) {
        const inv = await tx.inventario.findUnique({ where: { productoId_almacenId: { productoId: lote.productoId, almacenId: lote.almacenId } } });
        costo = Number(inv?.ultimoCosto ?? 0) || Number(inv?.costoPromedio ?? 0);
      }
      const nota = [`Baja del lote ${lote.numeroLote}${vencido ? ' (vencido)' : ''}`, dto.notas?.trim()].filter(Boolean).join(': ');
      const merma = await registrarMerma(tx, this.lotes, {
        productoId: lote.productoId, almacenId: lote.almacenId, cantidad, motivoId: motivoId!, notas: nota, usuarioId: userId,
        deLotes: [{ loteId: lote.id, cantidad, costo }], origenTipo: 'LOTE', origenId: lote.id,
      });
      await tx.productoLote.update({ where: { id: lote.id }, data: { estatus: vencido ? 'VENCIDO' : 'AGOTADO' } });
      return merma;
    }, { timeout: 30000 });
  }

  /** Costo que tendría la merma si se registrara ahora, por lote (no mueve nada). */
  async estimar(query: { productoId?: string; almacenId?: string; cantidad?: string }, tenantId?: number | null) {
    const productoId = Number(query.productoId), almacenId = Number(query.almacenId), cantidad = Number(query.cantidad);
    if (!productoId || !almacenId || !(cantidad > 0)) throw new BadRequestException('Indica producto, almacén y cantidad');
    await this.asegurarAlcance(almacenId, tenantId);
    return this.lotes.estimarSalida(this.prisma, productoId, almacenId, cantidad);
  }

  /** Regresa la mercancía a los lotes de donde salió; solo se puede una vez. */
  async cancelar(id: number, dto: CancelarMermaDto, userId: number, tenantId?: number | null) {
    const razon = dto.motivo?.trim();
    if (!razon) throw new BadRequestException('Indica el motivo');
    return this.prisma.$transaction(async (tx) => {
      const merma = await tx.merma.findUnique({ where: { id } });
      if (!merma) throw new NotFoundException('Merma no encontrada');
      await this.asegurarAlcance(merma.almacenId, tenantId);
      if (merma.estatus === 'CANCELADA') throw new BadRequestException('Esta merma ya está cancelada');
      // La tienda es dueña de su inventario y no baja mermas: cancelarla aquí dejaría dos cifras (ADR-016).
      if (!esTienda()) {
        const almacen = await tx.almacen.findUnique({ where: { id: merma.almacenId }, select: { sucursalId: true } });
        const sync = almacen && (await tx.sucursalSync.findUnique({ where: { sucursalId: almacen.sucursalId }, select: { activo: true } }));
        if (sync?.activo && enRango(merma.id, almacen.sucursalId)) {
          throw new BadRequestException(`La merma ${merma.folio} es de una tienda con servidor propio: se cancela en la tienda`);
        }
      }

      const movs = await tx.movimientoInventario.findMany({
        where: { referenciaTipo: 'MERMA', referenciaId: merma.id, tipoMovimiento: 'MERMA' },
        include: { lote: true },
        orderBy: { id: 'asc' },
      });
      const porciones: Porcion[] = movs.map((m) => ({
        loteId: m.loteId,
        numeroLote: m.lote?.numeroLote ?? null,
        cantidad: Number(m.cantidad),
        costo: Number(m.costoUnitario ?? 0),
        fechaCaducidad: m.lote?.fechaCaducidad?.toISOString().slice(0, 10) ?? null,
        fechaIngreso: m.lote?.fechaIngreso?.toISOString().slice(0, 10) ?? null,
        proveedorId: m.lote?.proveedorId ?? null,
      }));
      await this.lotes.entrada(tx, {
        productoId: merma.productoId, almacenId: merma.almacenId, tipo: 'AJUSTE_POSITIVO', porciones,
        referenciaTipo: 'MERMA', referenciaId: merma.id, usuarioId: userId,
        observaciones: `Cancelación de merma ${merma.folio}: ${razon}`,
      });
      return tx.merma.update({
        where: { id },
        data: { estatus: 'CANCELADA', canceladaPorId: userId, canceladaAt: new Date(), motivoCancelacion: razon },
      });
    }, { timeout: 30000 });
  }

  /** Cuánto costó la merma del periodo, por motivo, separando lo evitable. */
  async reporte(query: { desde?: string; hasta?: string; almacenId?: string }, tenantId?: number | null) {
    const where = await this.filtro(query, tenantId);
    where.estatus = 'ACTIVA';
    const grupos = await this.prisma.merma.groupBy({
      by: ['motivoId'],
      where,
      _sum: { costoTotal: true, cantidad: true },
      _count: { _all: true },
    });
    const motivos = await this.prisma.motivo.findMany({ where: { id: { in: grupos.map((g) => g.motivoId) } } });
    const porMotivo = grupos
      .map((g) => {
        const m = motivos.find((x) => x.id === g.motivoId);
        return {
          motivoId: g.motivoId,
          motivo: m?.descripcion ?? 'Sin motivo',
          evitable: m?.evitable ?? true,
          costo: r2(Number(g._sum.costoTotal ?? 0)),
          cantidad: Number(g._sum.cantidad ?? 0),
          registros: g._count._all,
        };
      })
      .sort((a, b) => b.costo - a.costo);
    const total = r2(porMotivo.reduce((s, x) => s + x.costo, 0));
    const evitable = r2(porMotivo.filter((x) => x.evitable).reduce((s, x) => s + x.costo, 0));
    return { total, evitable, noEvitable: r2(total - evitable), porMotivo };
  }

  private async filtro(query: { desde?: string; hasta?: string; almacenId?: string; motivoId?: string }, tenantId?: number | null) {
    const where: Prisma.MermaWhereInput = {};
    const fecha = rango(query.desde, query.hasta);
    if (fecha) where.fecha = fecha;
    if (query.motivoId) where.motivoId = Number(query.motivoId);
    const ids = await this.tenantScope.getAlmacenIdsForTenant(tenantId);
    if (query.almacenId) {
      const a = Number(query.almacenId);
      where.almacenId = ids === null || ids.includes(a) ? a : -1;
    } else {
      this.tenantScope.applyScope(where, ids, 'almacenId');
    }
    return where;
  }

  private async asegurarAlcance(almacenId: number, tenantId?: number | null) {
    const ids = await this.tenantScope.getAlmacenIdsForTenant(tenantId);
    if (ids !== null && !ids.includes(almacenId)) throw new NotFoundException('Almacén no encontrado');
  }
}
