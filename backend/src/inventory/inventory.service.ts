import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { InventarioLotesService } from '../common/services/inventario-lotes.service';
import { diaDeColumna } from '../common/utils/fechas';
import { AdjustInventoryDto, TransferInventoryDto, InventoryFilterDto, MovementFilterDto } from './dto/inventory.dto';

@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);

  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
    private lotes: InventarioLotesService,
  ) {}

  // Aplica el filtro de almacén por tenant a un `where` que puede ya traer un
  // almacenId explícito del query string. Si el almacén pedido no pertenece al
  // tenant del usuario, se responde vacío en vez de filtrar por otro almacén ajeno.
  // Ver docs/vault/Decisiones/ADR-006-aislamiento-multi-tenant.md
  private async scopeAlmacen(where: any, queryAlmacenId: number | undefined, tenantId?: number | null): Promise<boolean> {
    const almacenIds = await this.tenantScope.getAlmacenIdsForTenant(tenantId);
    if (queryAlmacenId) {
      if (almacenIds !== null && !almacenIds.includes(Number(queryAlmacenId))) return false; // fuera de alcance
      where.almacenId = queryAlmacenId;
    } else {
      this.tenantScope.applyScope(where, almacenIds, 'almacenId');
    }
    return true;
  }

  async getInventory(query: InventoryFilterDto, tenantId?: number | null) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    const enAlcance = await this.scopeAlmacen(where, query.almacenId, tenantId);
    if (!enAlcance) return { data: [], total: 0, page, limit, totalPages: 0 };

    if (query.filtro === 'agotados') {
      where.existenciaActual = { lte: this.prisma.inventario.fields.existenciaMinima };
    } else if (query.filtro === 'reorden') {
      where.existenciaActual = { lte: this.prisma.inventario.fields.puntoReorden };
    }

    if (query.search) {
      where.producto = {
        OR: [
          { descripcionCorta: { contains: query.search, mode: 'insensitive' } },
          { codigoInterno: { contains: query.search, mode: 'insensitive' } },
          { codigoBarras: { contains: query.search, mode: 'insensitive' } },
        ],
      };
    }

    const [data, total] = await Promise.all([
      this.prisma.inventario.findMany({
        where,
        skip,
        take: limit,
        include: {
          producto: {
            include: { categoria: true, unidadMedida: true },
          },
          almacen: true,
        },
        orderBy: [{ existenciaActual: 'asc' }],
      }),
      this.prisma.inventario.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getMovements(query: MovementFilterDto, tenantId?: number | null) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    const enAlcance = await this.scopeAlmacen(where, query.almacenId, tenantId);
    if (!enAlcance) return { data: [], total: 0, page, limit, totalPages: 0 };

    if (query.productoId) where.productoId = query.productoId;
    if (query.tipoMovimiento) where.tipoMovimiento = query.tipoMovimiento;
    if (query.fechaInicio || query.fechaFin) {
      where.fechaMovimiento = {};
      if (query.fechaInicio) where.fechaMovimiento.gte = query.fechaInicio;
      if (query.fechaFin) where.fechaMovimiento.lte = query.fechaFin;
    }

    const [data, total] = await Promise.all([
      this.prisma.movimientoInventario.findMany({
        where,
        skip,
        take: limit,
        include: {
          producto: { select: { id: true, descripcionCorta: true, codigoInterno: true } },
          almacen: { select: { id: true, nombre: true } },
          usuario: { select: { id: true, nombre: true, apellidos: true } },
          lote: { select: { id: true, numeroLote: true } },
        },
        orderBy: { fechaMovimiento: 'desc' },
      }),
      this.prisma.movimientoInventario.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  /**
   * Ajuste de conteo. Mueve también los lotes: el faltante sale del lote elegido o por PEPS;
   * el sobrante entra al lote elegido o sin lote. Antes sólo cambiaba la existencia y los
   * lotes dejaban de coincidir con ella (Fase 6, ADR-016).
   */
  async adjust(dto: AdjustInventoryDto, userId: number) {
    // La merma tiene su módulo (motivo, costo y cancelación); aquí solo ajustes.
    if (dto.tipoMovimiento === 'MERMA') {
      throw new BadRequestException('Registra la merma en Inventarios → Mermas, con su motivo');
    }
    if (dto.tipoMovimiento !== 'AJUSTE_NEGATIVO' && dto.tipoMovimiento !== 'AJUSTE_POSITIVO') {
      throw new BadRequestException('Tipo de ajuste no válido');
    }
    const { productoId, almacenId, cantidad } = dto;
    const llave = { productoId_almacenId: { productoId, almacenId } };

    return this.prisma.$transaction(async (tx) => {
      // Mismo orden que salida(): existencia y luego lote. Una venta del mismo lote espera
      // y lo que se revisa abajo ya es lo que hay (ADR-016).
      await tx.$queryRawUnsafe(
        `SELECT "id" FROM "inventario" WHERE "producto_id" = $1 AND "almacen_id" = $2 FOR UPDATE`,
        productoId, almacenId,
      );
      if (dto.loteId) await tx.$queryRawUnsafe(`SELECT "id" FROM "producto_lotes" WHERE "id" = $1 FOR UPDATE`, dto.loteId);
      const inv = await tx.inventario.findUnique({ where: llave });
      if (!inv) throw new NotFoundException('Producto no encontrado en el almacén');
      const costoBase = Number(inv.ultimoCosto) || Number(inv.costoPromedio) || 0;

      const lote = dto.loteId ? await tx.productoLote.findUnique({ where: { id: dto.loteId } }) : null;
      if (dto.loteId && (!lote || lote.productoId !== productoId || lote.almacenId !== almacenId)) {
        throw new BadRequestException('El lote no es de este producto y almacén');
      }
      const costo = Number(lote?.costoUnitario ?? 0) || costoBase;
      const comun = { productoId, almacenId, referenciaTipo: 'AJUSTE' as const, usuarioId: userId, observaciones: dto.observaciones };

      if (dto.tipoMovimiento === 'AJUSTE_NEGATIVO') {
        if (lote && cantidad > Number(lote.cantidadActual) + 0.00001) {
          throw new BadRequestException(`El lote ${lote.numeroLote} sólo tiene ${Number(lote.cantidadActual)}`);
        }
        await this.lotes.salida(tx, {
          ...comun, tipo: 'AJUSTE_NEGATIVO', cantidad,
          deLotes: lote ? [{ loteId: lote.id, cantidad, costo }] : undefined,
        });
      } else {
        await this.lotes.entrada(tx, {
          ...comun, tipo: 'AJUSTE_POSITIVO',
          porciones: [{
            loteId: lote?.id ?? null, numeroLote: lote?.numeroLote ?? null, cantidad, costo,
            fechaCaducidad: lote?.fechaCaducidad ? diaDeColumna(lote.fechaCaducidad) : null,
            fechaIngreso: lote ? diaDeColumna(lote.fechaIngreso) : null,
            proveedorId: lote?.proveedorId ?? null,
          }],
        });
      }

      return tx.inventario.findUnique({
        where: llave,
        include: {
          producto: { select: { id: true, descripcionCorta: true, codigoInterno: true } },
          almacen: { select: { id: true, nombre: true } },
        },
      });
    });
  }

  /**
   * Traspaso inmediato entre almacenes (el de envío y recepción está en /traspasos).
   * Mueve los lotes con su costo y caducidad; antes la mercancía llegaba sin lote.
   */
  async transfer(dto: TransferInventoryDto, userId: number) {
    if (dto.almacenOrigenId === dto.almacenDestinoId) {
      throw new BadRequestException('Los almacenes deben ser diferentes');
    }
    await this.prisma.$transaction((tx) =>
      this.lotes.traspasar(tx, {
        productoId: dto.productoId,
        origenId: dto.almacenOrigenId,
        destinoId: dto.almacenDestinoId,
        cantidad: dto.cantidad,
        referenciaTipo: 'TRASPASO',
        usuarioId: userId,
        observaciones: dto.observaciones,
      }),
    );
    return { message: 'Traspaso exitoso' };
  }

  async findLotes(query: { page?: number; limit?: number; productoId?: number; almacenId?: number; estatus?: string; orden?: string }) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 30;
    const skip = (page - 1) * limit;

    const where: any = {};
    // El controlador no tipa el query: llegan como texto y Prisma los rechazaba (ADR-016).
    if (query.productoId) where.productoId = Number(query.productoId);
    if (query.almacenId) where.almacenId = Number(query.almacenId);
    if (query.estatus) where.estatus = query.estatus;

    const [data, total] = await Promise.all([
      this.prisma.productoLote.findMany({
        where,
        skip,
        take: limit,
        include: {
          producto: { select: { id: true, descripcionCorta: true, codigoInterno: true } },
          almacen: { select: { id: true, nombre: true } },
          proveedor: { select: { id: true, razonSocial: true } },
        },
        orderBy: query.orden === 'recientes' ? { updatedAt: 'desc' } : { fechaCaducidad: 'asc' },
      }),
      this.prisma.productoLote.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }
}
