import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';

@Injectable()
export class FacturacionService {
  private readonly logger = new Logger(FacturacionService.name);
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
  ) {}

  // ==================== REMISIONES ====================

  async getRemisiones(query: any, tenantId?: number | null) {
    const page = Number(query.page) || 1; const limit = Number(query.limit) || 20;
    const where: any = {};
    if (query.estatus) where.estatus = query.estatus;
    if (query.clienteId) where.clienteId = +query.clienteId;
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    this.tenantScope.applyScope(where, sucursalIds);

    const [data, total] = await Promise.all([
      this.prisma.remision.findMany({
        where, skip: (page - 1) * limit, take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          cliente: { select: { razonSocial: true, rfc: true } },
          usuario: { select: { nombre: true } },
          _count: { select: { detalles: true } },
        },
      }),
      this.prisma.remision.count({ where }),
    ]);
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getRemision(id: number, tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where: any = { id };
    this.tenantScope.applyScope(where, sucursalIds);

    const r = await this.prisma.remision.findFirst({
      where,
      include: {
        cliente: true, venta: { select: { folio: true } },
        detalles: { include: { producto: { select: { descripcionCorta: true, codigoInterno: true } } } },
      },
    });
    if (!r) throw new NotFoundException('Remision no encontrada');
    return r;
  }

  async crearRemision(data: any, userId: number) {
    const folio = await this.generarFolio('REM');

    let subtotal = 0;
    const detalles = [];
    for (const d of data.items) {
      const prod = await this.prisma.producto.findUnique({ where: { id: d.productoId } });
      if (!prod) throw new NotFoundException(`Producto ${d.productoId} no encontrado`);
      const sub = d.cantidad * (d.precioUnitario || Number(prod.precioMenudeo));
      subtotal += sub;
      detalles.push({ productoId: d.productoId, cantidad: d.cantidad, precioUnitario: d.precioUnitario || Number(prod.precioMenudeo), subtotal: sub });
    }
    const iva = subtotal * 0.16;
    const total = subtotal + iva;

    return this.prisma.remision.create({
      data: {
        folio, clienteId: data.clienteId, sucursalId: data.sucursalId || 1,
        usuarioId: userId, direccionEntrega: data.direccionEntrega,
        subtotal, iva, total, observaciones: data.observaciones,
        detalles: { create: detalles },
      },
      include: { detalles: { include: { producto: true } }, cliente: true },
    });
  }

  async entregarRemision(id: number) {
    const r = await this.prisma.remision.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Remision no encontrada');
    return this.prisma.remision.update({ where: { id }, data: { estatus: 'ENTREGADA', fechaEntrega: new Date() } });
  }

  async facturarRemision(remisionId: number, userId: number) {
    const remision = await this.prisma.remision.findUnique({
      where: { id: remisionId },
      include: { cliente: true, detalles: { include: { producto: true } } },
    });
    if (!remision) throw new NotFoundException('Remision no encontrada');
    if (remision.facturada) throw new BadRequestException('Remision ya facturada');

    const folio = await this.generarFolio('VT');
    const venta = await this.prisma.venta.create({
      data: {
        folio, sucursalId: remision.sucursalId, clienteId: remision.clienteId,
        usuarioId: userId, tipoVenta: 'CREDITO',
        subtotal: remision.subtotal, iva: remision.iva, total: remision.total,
        metodoPago: 'EFECTIVO' as any,
        detalles: {
          create: remision.detalles.map((d) => ({
            productoId: d.productoId, cantidad: d.cantidad,
            precioUnitario: d.precioUnitario, subtotal: Number(d.subtotal),
            iva: 16, total: Number(d.subtotal) * 1.16,
          })),
        },
      },
    } as any);

    await this.prisma.remision.update({
      where: { id: remisionId },
      data: { estatus: 'FACTURADA', facturada: true, ventaId: venta.id },
    });

    if (remision.clienteId) {
      await this.prisma.cuentaCobrar.create({
        data: {
          ventaId: venta.id, clienteId: remision.clienteId,
          fechaVenta: new Date(), fechaVencimiento: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          montoOriginal: Number(remision.total), saldoPendiente: Number(remision.total),
          diasCredito: 30, estatus: 'PENDIENTE',
        },
      });
    }

    return { remision: remision.folio, venta: venta.folio, total: venta.total };
  }

  // ==================== CONSULTA FACTURAS ====================

  async consultarFacturas(query: any, tenantId?: number | null) {
    const page = Number(query.page) || 1; const limit = Number(query.limit) || 20;
    const where: any = {};
    if (query.estatus) where.estatus = query.estatus;
    if (query.clienteId) where.venta = { clienteId: +query.clienteId };
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (sucursalIds !== null) {
      where.venta = { ...(where.venta || {}), sucursalId: { in: sucursalIds } };
    }
    if (query.fechaInicio || query.fechaFin) {
      where.fechaTimbrado = {};
      if (query.fechaInicio) where.fechaTimbrado.gte = new Date(query.fechaInicio);
      if (query.fechaFin) where.fechaTimbrado.lte = new Date(query.fechaFin + 'T23:59:59.999Z');
    }

    const [data, total] = await Promise.all([
      this.prisma.cfdiComplemento.findMany({
        where, skip: (page - 1) * limit, take: limit,
        orderBy: { fechaTimbrado: 'desc' },
        include: {
          venta: {
            include: {
              cliente: { select: { razonSocial: true, rfc: true } },
            },
          },
        },
      }),
      this.prisma.cfdiComplemento.count({ where }),
    ]);
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  // ==================== CANCELAR FACTURA ====================

  async cancelarFactura(cfdiId: number, motivo: string) {
    const cfdi = await this.prisma.cfdiComplemento.findUnique({ where: { id: cfdiId } });
    if (!cfdi) throw new NotFoundException('CFDI no encontrado');
    if (cfdi.estatus === 'CANCELADO') throw new BadRequestException('CFDI ya cancelado');

    return this.prisma.cfdiComplemento.update({
      where: { id: cfdiId },
      data: { estatus: 'CANCELADO', motivoCancelacion: motivo, fechaCancelacion: new Date() },
    });
  }

  // ==================== UTIL ====================

  private async generarFolio(prefijo: string): Promise<string> {
    const y = new Date().getFullYear().toString();
    const m = (new Date().getMonth() + 1).toString().padStart(2, '0');
    let table: any = this.prisma.venta;
    if (prefijo === 'REM') table = this.prisma.remision;
    const last = await table.findFirst({
      where: { folio: { startsWith: `${prefijo}-${y}${m}-` } }, orderBy: { id: 'desc' },
    });
    let c = 1;
    if (last) c = parseInt(last.folio.split('-')[2], 10) + 1;
    return `${prefijo}-${y}${m}-${c.toString().padStart(6, '0')}`;
  }
}
