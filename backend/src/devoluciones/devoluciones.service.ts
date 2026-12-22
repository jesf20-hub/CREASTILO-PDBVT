import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';

@Injectable()
export class DevolucionesService {
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
  ) {}

  // Devolucion no tiene sucursalId propio — se filtra vía venta.sucursalId (siempre
  // presente, a diferencia de CxP; ver docs/vault/Decisiones/ADR-006-aislamiento-multi-tenant.md)
  async findAll(query: { page?: number; limit?: number; ventaId?: number; estatus?: string }, tenantId?: number | null) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.ventaId) where.ventaId = query.ventaId;
    if (query.estatus) where.estatus = query.estatus;
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (sucursalIds !== null) where.venta = { sucursalId: { in: sucursalIds } };

    const [data, total] = await Promise.all([
      this.prisma.devolucion.findMany({
        where, skip, take: limit,
        include: {
          venta: { select: { id: true, folio: true, total: true } },
          usuario: { select: { id: true, nombre: true, apellidos: true } },
          _count: { select: { detalles: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.devolucion.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: number, tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where: any = { id };
    if (sucursalIds !== null) where.venta = { sucursalId: { in: sucursalIds } };

    const d = await this.prisma.devolucion.findFirst({
      where,
      include: {
        venta: { include: { cliente: { select: { razonSocial: true } } } },
        usuario: { select: { id: true, nombre: true, apellidos: true } },
        detalles: { include: { producto: { select: { id: true, descripcionCorta: true } } } },
      },
    });
    if (!d) throw new NotFoundException('Devolución no encontrada');
    return d;
  }

  async create(dto: any, userId: number) {
    const venta = await this.prisma.venta.findUnique({ where: { id: dto.ventaId }, include: { detalles: true } });
    if (!venta) throw new NotFoundException('Venta no encontrada');
    if (venta.estatus === 'CANCELADA') throw new BadRequestException('No se puede devolver una venta cancelada');

    const folio = await this.generateFolio();
    let subtotal = 0, ivaTotal = 0;

    const detallesData = (dto.items || []).map((item: any) => {
      const detalleVenta = venta.detalles.find((d) => d.id === item.ventaDetalleId);
      if (!detalleVenta) throw new NotFoundException(`Detalle de venta ${item.ventaDetalleId} no encontrado`);

      const itemSubtotal = item.cantidad * Number(detalleVenta.precioUnitario);
      const itemIva = itemSubtotal * (Number(detalleVenta.iva) / 100);
      subtotal += itemSubtotal;
      ivaTotal += itemIva;

      return {
        ventaDetalleId: item.ventaDetalleId,
        productoId: detalleVenta.productoId,
        cantidad: item.cantidad,
        precioUnitario: detalleVenta.precioUnitario,
        subtotal: itemSubtotal,
        iva: Number(detalleVenta.iva),
        total: itemSubtotal + itemIva,
      };
    });

    return this.prisma.$transaction(async (tx) => {
      const dev = await tx.devolucion.create({
        data: {
          folio,
          ventaId: dto.ventaId,
          usuarioId: userId,
          motivo: dto.motivo,
          tipoDevolucion: dto.tipoDevolucion || 'DEVOLUCION',
          subtotal: Math.round(subtotal * 100) / 100,
          iva: Math.round(ivaTotal * 100) / 100,
          total: Math.round((subtotal + ivaTotal) * 100) / 100,
          detalles: { create: detallesData },
        },
        include: { detalles: true },
      });

      for (const item of detallesData) {
        await tx.inventario.upsert({
          where: { productoId_almacenId: { productoId: item.productoId, almacenId: venta.sucursalId } },
          create: {
            productoId: item.productoId,
            almacenId: venta.sucursalId,
            existenciaActual: item.cantidad,
            ultimoCosto: item.precioUnitario,
          },
          update: { existenciaActual: { increment: item.cantidad } },
        });

        if (item.loteId) {
          await tx.productoLote.update({
            where: { id: item.loteId },
            data: { cantidadActual: { increment: item.cantidad } },
          });
        }
      }

      return dev;
    });
  }

  private async generateFolio(): Promise<string> {
    const anio = new Date().getFullYear().toString().slice(-2);
    const last = await this.prisma.devolucion.findFirst({
      where: { folio: { startsWith: `DEV-${anio}-` } },
      orderBy: { id: 'desc' },
    });
    let consecutivo = 1;
    if (last) {
      const parts = last.folio.split('-');
      consecutivo = parseInt(parts[2], 10) + 1;
    }
    return `DEV-${anio}-${consecutivo.toString().padStart(6, '0')}`;
  }
}
