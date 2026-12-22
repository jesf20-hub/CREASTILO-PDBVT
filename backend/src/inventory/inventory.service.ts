import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { AdjustInventoryDto, TransferInventoryDto, InventoryFilterDto, MovementFilterDto } from './dto/inventory.dto';

@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);

  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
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
    const page = query.page || 1;
    const limit = query.limit || 20;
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
    const page = query.page || 1;
    const limit = query.limit || 20;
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

  async adjust(dto: AdjustInventoryDto, userId: number) {
    const inventory = await this.prisma.inventario.findUnique({
      where: {
        productoId_almacenId: {
          productoId: dto.productoId,
          almacenId: dto.almacenId,
        },
      },
    });

    if (!inventory) throw new NotFoundException('Producto no encontrado en el almacén');

    const isReduction = dto.tipoMovimiento === 'AJUSTE_NEGATIVO' || dto.tipoMovimiento === 'MERMA';
    if (isReduction && dto.cantidad > Number(inventory.existenciaActual)) {
      throw new BadRequestException('Cantidad insuficiente en inventario');
    }

    const cantidad = isReduction ? -dto.cantidad : dto.cantidad;
    const nuevaExistencia = Math.max(0, Number(inventory.existenciaActual) + cantidad);

    return this.prisma.$transaction(async (tx) => {
      await tx.movimientoInventario.create({
        data: {
          productoId: dto.productoId,
          almacenId: dto.almacenId,
          tipoMovimiento: dto.tipoMovimiento as any,
          cantidad: dto.cantidad,
          costoUnitario: inventory.ultimoCosto || 0,
          costoTotal: (inventory.ultimoCosto?.toNumber() || 0) * dto.cantidad,
          existenciaAntes: inventory.existenciaActual,
          existenciaDespues: nuevaExistencia,
          usuarioId: userId,
          observaciones: dto.observaciones,
        },
      });

      return tx.inventario.update({
        where: {
          productoId_almacenId: {
            productoId: dto.productoId,
            almacenId: dto.almacenId,
          },
        },
        data: { existenciaActual: nuevaExistencia },
        include: {
          producto: { select: { id: true, descripcionCorta: true, codigoInterno: true } },
          almacen: { select: { id: true, nombre: true } },
        },
      });
    });
  }

  async transfer(dto: TransferInventoryDto, userId: number) {
    if (dto.almacenOrigenId === dto.almacenDestinoId) {
      throw new BadRequestException('Los almacenes deben ser diferentes');
    }

    const origen = await this.prisma.inventario.findUnique({
      where: {
        productoId_almacenId: {
          productoId: dto.productoId,
          almacenId: dto.almacenOrigenId,
        },
      },
    });

    if (!origen || origen.existenciaActual.toNumber() < dto.cantidad) {
      throw new BadRequestException('Cantidad insuficiente en almacén origen');
    }

    const destino = await this.prisma.inventario.upsert({
      where: {
        productoId_almacenId: {
          productoId: dto.productoId,
          almacenId: dto.almacenDestinoId,
        },
      },
      create: {
        productoId: dto.productoId,
        almacenId: dto.almacenDestinoId,
        existenciaActual: 0,
        ultimoCosto: origen.ultimoCosto,
        costoPromedio: origen.costoPromedio,
      },
      update: {},
    });

    return this.prisma.$transaction(async (tx) => {
      await tx.movimientoInventario.create({
        data: {
          productoId: dto.productoId,
          almacenId: dto.almacenOrigenId,
          tipoMovimiento: 'TRASPASO_SALIDA',
          cantidad: dto.cantidad,
          costoUnitario: origen.ultimoCosto || 0,
          costoTotal: (origen.ultimoCosto?.toNumber() || 0) * dto.cantidad,
          existenciaAntes: origen.existenciaActual,
          existenciaDespues: origen.existenciaActual.toNumber() - dto.cantidad,
          usuarioId: userId,
          observaciones: dto.observaciones,
        },
      });

      await tx.movimientoInventario.create({
        data: {
          productoId: dto.productoId,
          almacenId: dto.almacenDestinoId,
          tipoMovimiento: 'TRASPASO_ENTRADA',
          cantidad: dto.cantidad,
          costoUnitario: origen.ultimoCosto || 0,
          costoTotal: (origen.ultimoCosto?.toNumber() || 0) * dto.cantidad,
          existenciaAntes: destino.existenciaActual,
          existenciaDespues: destino.existenciaActual.toNumber() + dto.cantidad,
          usuarioId: userId,
          observaciones: dto.observaciones,
        },
      });

      await tx.inventario.update({
        where: {
          productoId_almacenId: {
            productoId: dto.productoId,
            almacenId: dto.almacenOrigenId,
          },
        },
        data: { existenciaActual: { decrement: dto.cantidad } },
      });

      await tx.inventario.update({
        where: {
          productoId_almacenId: {
            productoId: dto.productoId,
            almacenId: dto.almacenDestinoId,
          },
        },
        data: { existenciaActual: { increment: dto.cantidad } },
      });

      return { message: 'Traspaso exitoso' };
    });
  }

  async findLotes(query: { page?: number; limit?: number; productoId?: number; almacenId?: number; estatus?: string }) {
    const page = query.page || 1;
    const limit = query.limit || 30;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.productoId) where.productoId = query.productoId;
    if (query.almacenId) where.almacenId = query.almacenId;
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
        orderBy: { fechaCaducidad: 'asc' },
      }),
      this.prisma.productoLote.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }
}
