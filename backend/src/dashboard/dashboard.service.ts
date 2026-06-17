import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(private prisma: PrismaService) {}

  async getDashboard() {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);

    const [
      ventasDia,
      ventasAyer,
      ventasMes,
      ventasMesUtilidad,
      ventasDiaCount,
      inventarioValorizado,
      productosAgotados,
      productosReorden,
      cxcTotal,
      cxpTotal,
      topProductos,
      lotesPorCaducar,
      ventasUltimas,
    ] = await Promise.all([
      this.getVentasPeriodo(startOfDay, now),
      this.getVentasPeriodo(startOfYesterday, startOfDay),
      this.getVentasPeriodo(startOfMonth, now),
      this.getUtilidadPeriodo(startOfMonth, now),
      this.getVentasCount(startOfDay, now),
      this.getInventarioValorizado(),
      this.getProductosAgotados(),
      this.getProductosReorden(),
      this.getCxcTotal(),
      this.getCxpTotal(),
      this.getTopProductos(startOfMonth, now),
      this.getLotesPorCaducar(30),
      this.getUltimasVentas(),
    ]);

    return {
      ventasDia: { ...ventasDia, ayer: ventasAyer.total },
      ventasMes: { ...ventasMes, utilidad: ventasMesUtilidad },
      ventasDiaCount,
      inventarioValorizado,
      productosAgotados,
      productosReorden,
      cxcTotal,
      cxpTotal,
      topProductos,
      lotesPorCaducar,
      ventasUltimas,
      fechaActualizacion: now,
      alertas: await this.getAlertas(),
    };
  }

  private async getVentasPeriodo(inicio: Date, fin: Date) {
    const result = await this.prisma.venta.aggregate({
      where: { createdAt: { gte: inicio, lte: fin }, estatus: 'COMPLETADA' },
      _sum: { total: true, descuento: true, iva: true, subtotal: true },
      _count: true,
    });
    return {
      total: result._sum.total || 0,
      subtotal: result._sum.subtotal || 0,
      descuento: result._sum.descuento || 0,
      iva: result._sum.iva || 0,
      count: result._count,
    };
  }

  private async getVentasCount(inicio: Date, fin: Date) {
    return this.prisma.venta.count({
      where: { createdAt: { gte: inicio, lte: fin }, estatus: 'COMPLETADA' },
    });
  }

  private async getInventarioValorizado() {
    const inventario = await this.prisma.inventario.findMany({
      where: { existenciaActual: { gt: 0 } },
      include: { producto: { select: { precioMenudeo: true } } },
    });

    return inventario.reduce(
      (acc, item) => ({
        valorCosto: acc.valorCosto + Number(item.existenciaActual) * Number(item.costoPromedio || 0),
        valorVenta: acc.valorVenta + Number(item.existenciaActual) * Number(item.producto.precioMenudeo || 0),
        totalProductos: acc.totalProductos + 1,
        totalUnidades: acc.totalUnidades + Number(item.existenciaActual),
      }),
      { valorCosto: 0, valorVenta: 0, totalProductos: 0, totalUnidades: 0 },
    );
  }

  private async getProductosAgotados() {
    return this.prisma.inventario.count({
      where: {
        existenciaActual: { lte: this.prisma.inventario.fields.existenciaMinima },
        existenciaMinima: { gt: 0 },
      },
    });
  }

  private async getProductosReorden() {
    return this.prisma.inventario.count({
      where: {
        existenciaActual: { lte: this.prisma.inventario.fields.puntoReorden },
        puntoReorden: { gt: 0 },
      },
    });
  }

  private async getCxcTotal() {
    const result = await this.prisma.cuentaCobrar.aggregate({
      where: { estatus: { in: ['PENDIENTE', 'VENCIDA'] } },
      _sum: { saldoPendiente: true },
      _count: true,
    });
    return { total: result._sum.saldoPendiente || 0, count: result._count };
  }

  private async getCxpTotal() {
    const result = await this.prisma.cuentaPagar.aggregate({
      where: { estatus: { in: ['PENDIENTE', 'VENCIDA'] } },
      _sum: { saldoPendiente: true },
      _count: true,
    });
    return { total: result._sum.saldoPendiente || 0, count: result._count };
  }

  private async getTopProductos(inicio: Date, fin: Date) {
    const detalles = await this.prisma.ventaDetalle.groupBy({
      by: ['productoId'],
      where: {
        createdAt: { gte: inicio, lte: fin },
        venta: { estatus: 'COMPLETADA' },
      },
      _sum: { cantidad: true, total: true, utilidad: true },
      orderBy: { _sum: { cantidad: 'desc' } },
      take: 10,
    });

    const productos = await Promise.all(
      detalles.map(async (d) => {
        const p = await this.prisma.producto.findUnique({
          where: { id: d.productoId },
          select: { id: true, descripcionCorta: true, codigoInterno: true },
        });
        return {
          ...p,
          cantidadVendida: d._sum.cantidad,
          totalVentas: d._sum.total,
          utilidad: d._sum.utilidad,
        };
      }),
    );

    return productos;
  }

  private async getLotesPorCaducar(dias: number) {
    const fechaLimite = new Date();
    fechaLimite.setDate(fechaLimite.getDate() + dias);

    return this.prisma.productoLote.count({
      where: {
        estatus: 'DISPONIBLE',
        fechaCaducidad: { not: null, lte: fechaLimite },
        cantidadActual: { gt: 0 },
      },
    });
  }

  private async getUtilidadPeriodo(inicio: Date, fin: Date) {
    const result = await this.prisma.ventaDetalle.aggregate({
      where: {
        createdAt: { gte: inicio, lte: fin },
        venta: { estatus: 'COMPLETADA' },
      },
      _sum: { utilidad: true },
    });
    return result._sum.utilidad || 0;
  }

  private async getAlertas() {
    const now = new Date();
    const alertas: any[] = [];

    const pendientesAprob = await this.prisma.solicitudCompra.count({
      where: { estatus: 'PENDIENTE_APROBACION' },
    });
    if (pendientesAprob > 0) {
      alertas.push({ tipo: 'warning', mensaje: `${pendientesAprob} solicitudes de compra pendientes de aprobar`, link: '/purchases/requisitions' });
    }

    const productosBajos = await this.prisma.inventario.count({
      where: {
        existenciaActual: { lte: this.prisma.inventario.fields.existenciaMinima },
        existenciaMinima: { gt: 0 },
      },
    });
    if (productosBajos > 0) {
      alertas.push({ tipo: 'danger', mensaje: `${productosBajos} productos por debajo del stock mínimo`, link: '/inventory' });
    }

    const lotesVencidos = await this.prisma.productoLote.count({
      where: { fechaCaducidad: { lte: now }, estatus: 'DISPONIBLE' },
    });
    if (lotesVencidos > 0) {
      alertas.push({ tipo: 'danger', mensaje: `${lotesVencidos} lotes vencidos sin manejar`, link: '/inventory/lotes' });
    }

    const ocPendientes = await this.prisma.ordenCompra.count({
      where: { estatus: { in: ['PENDIENTE_APROBACION', 'APROBADA'] } },
    });
    if (ocPendientes > 0) {
      alertas.push({ tipo: 'info', mensaje: `${ocPendientes} órdenes de compra pendientes`, link: '/purchases/orders' });
    }

    return alertas;
  }

  private async getUltimasVentas() {
    return this.prisma.venta.findMany({
      where: { estatus: 'COMPLETADA' },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { id: true, folio: true, total: true, createdAt: true },
    });
  }
}
