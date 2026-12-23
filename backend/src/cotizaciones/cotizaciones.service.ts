import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';

@Injectable()
export class CotizacionesService {
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
  ) {}

  async findAll(query: { page?: number; limit?: number; clienteId?: number; estatus?: string }, tenantId?: number | null) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.clienteId) where.clienteId = query.clienteId;
    if (query.estatus) where.estatus = query.estatus;
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    this.tenantScope.applyScope(where, sucursalIds);

    const [data, total] = await Promise.all([
      this.prisma.cotizacion.findMany({
        where, skip, take: limit,
        include: {
          cliente: { select: { id: true, razonSocial: true, rfc: true } },
          usuario: { select: { id: true, nombre: true, apellidos: true } },
          _count: { select: { detalles: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.cotizacion.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: number, tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where: any = { id };
    this.tenantScope.applyScope(where, sucursalIds);

    const c = await this.prisma.cotizacion.findFirst({
      where,
      include: {
        cliente: true,
        sucursal: { select: { id: true, nombre: true } },
        usuario: { select: { id: true, nombre: true, apellidos: true } },
        detalles: { include: { producto: { select: { id: true, descripcionCorta: true, codigoInterno: true } } } },
      },
    });
    if (!c) throw new NotFoundException('Cotización no encontrada');
    return c;
  }

  async create(dto: any, userId: number) {
    const folio = await this.generateFolio();
    let subtotal = 0, ivaTotal = 0;

    const detallesData = (dto.items || []).map((item: any) => {
      const itemSubtotal = item.cantidad * item.precioUnitario;
      const itemIva = itemSubtotal * (tasaIva(item) / 100);
      subtotal += itemSubtotal;
      ivaTotal += itemIva;
      return {
        productoId: item.productoId,
        cantidad: item.cantidad,
        precioUnitario: item.precioUnitario,
        descuento: item.descuento || 0,
        subtotal: itemSubtotal,
        iva: tasaIva(item),
        total: itemSubtotal + itemIva,
      };
    });

    return this.prisma.cotizacion.create({
      data: {
        folio,
        clienteId: dto.clienteId,
        sucursalId: dto.sucursalId || 1,
        usuarioId: userId,
        validezDias: dto.validezDias || 7,
        observaciones: dto.observaciones,
        subtotal: Math.round(subtotal * 100) / 100,
        iva: Math.round(ivaTotal * 100) / 100,
        total: Math.round((subtotal + ivaTotal) * 100) / 100,
        detalles: { create: detallesData },
      },
      include: { detalles: { include: { producto: true } }, cliente: true },
    });
  }

  async update(id: number, dto: any) {
    const c = await this.prisma.cotizacion.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Cotización no encontrada');

    if (dto.items) {
      await this.prisma.cotizacionDetalle.deleteMany({ where: { cotizacionId: id } });
      let subtotal = 0, ivaTotal = 0;
      const detallesData = dto.items.map((item: any) => {
        const itemSubtotal = item.cantidad * item.precioUnitario;
        const itemIva = itemSubtotal * (tasaIva(item) / 100);
        subtotal += itemSubtotal;
        ivaTotal += itemIva;
        return {
          productoId: item.productoId,
          cantidad: item.cantidad,
          precioUnitario: item.precioUnitario,
          descuento: item.descuento || 0,
          subtotal: itemSubtotal,
          iva: tasaIva(item),
          total: itemSubtotal + itemIva,
        };
      });
      dto.subtotal = Math.round(subtotal * 100) / 100;
      dto.iva = Math.round(ivaTotal * 100) / 100;
      dto.total = Math.round((subtotal + ivaTotal) * 100) / 100;
      dto.detalles = { create: detallesData };
    }

    const { items, ...updateData } = dto;
    return this.prisma.cotizacion.update({
      where: { id },
      data: updateData,
      include: { detalles: { include: { producto: true } }, cliente: true },
    });
  }

  async convertirAOrden(id: number, sucursalId: number, userId: number) {
    const cot = await this.prisma.cotizacion.findUnique({
      where: { id },
      include: { detalles: true },
    });
    if (!cot) throw new NotFoundException('Cotización no encontrada');

    const folio = await this.generateFolioVenta();
    await this.prisma.cotizacion.update({ where: { id }, data: { estatus: 'CONVERTIDA' } });

    return this.prisma.venta.create({
      data: {
        folio,
        sucursalId,
        clienteId: cot.clienteId,
        usuarioId: userId,
        cotizacionId: cot.id,
        subtotal: cot.subtotal,
        iva: cot.iva,
        total: cot.total,
        detalles: {
          create: cot.detalles.map((d) => ({
            productoId: d.productoId,
            cantidad: d.cantidad,
            precioUnitario: d.precioUnitario,
            descuento: d.descuento,
            iva: Number(d.iva),
            subtotal: d.subtotal,
            total: d.total,
            costoUnitario: 0,
          })),
        },
      },
      include: { detalles: { include: { producto: true } } },
    });
  }

  private async generateFolio(): Promise<string> {
    const anio = new Date().getFullYear().toString().slice(-2);
    const last = await this.prisma.cotizacion.findFirst({
      where: { folio: { startsWith: `COT-${anio}-` } },
      orderBy: { id: 'desc' },
    });
    let consecutivo = 1;
    if (last) {
      const parts = last.folio.split('-');
      consecutivo = parseInt(parts[2], 10) + 1;
    }
    return `COT-${anio}-${consecutivo.toString().padStart(6, '0')}`;
  }

  private async generateFolioVenta(): Promise<string> {
    const anioMes = new Date().toISOString().slice(2, 7).replace('-', '');
    const last = await this.prisma.venta.findFirst({
      where: { folio: { startsWith: `V${anioMes}` } },
      orderBy: { id: 'desc' },
    });
    let consecutivo = 1;
    if (last) {
      const num = parseInt(last.folio.slice(7), 10);
      consecutivo = num + 1;
    }
    return `V${anioMes}${consecutivo.toString().padStart(6, '0')}`;
  }
}

/** Tasa del renglón en por ciento: 0 es válida (abarrotes exentos); 16 si no la trae. */
function tasaIva(item: { iva?: unknown }): number {
  return item.iva != null ? Number(item.iva) : 16;
}
