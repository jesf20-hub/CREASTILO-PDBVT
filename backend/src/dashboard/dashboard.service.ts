import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { hoy, inicioDelDia, sumarDias } from '../common/utils/fechas';

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
  ) {}

  // Ver docs/vault/Decisiones/ADR-006-aislamiento-multi-tenant.md — sucursalIds y
  // almacenIds se resuelven una sola vez aquí y se pasan a cada sub-consulta, en
  // vez de que cada una vuelva a preguntarle al tenant (evita N round-trips extra).
  async getDashboard(tenantId?: number | null) {
    // Días de la tienda, como los reportes y la merma. Antes las ventas usaban el día del
    // servidor y cerca de medianoche no cuadraban con la merma (Fase 6, ADR-016).
    const now = new Date();
    const dia = hoy();
    const startOfDay = inicioDelDia(dia);
    const startOfMonth = inicioDelDia(dia.slice(0, 8) + '01');
    const startOfYesterday = inicioDelDia(sumarDias(dia, -1));
    const endOfDay = inicioDelDia(sumarDias(dia, 1));

    const [sucursalIds, almacenIds] = await Promise.all([
      this.tenantScope.getSucursalIdsForTenant(tenantId),
      this.tenantScope.getAlmacenIdsForTenant(tenantId),
    ]);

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
      mermasDia,
      mermasMes,
    ] = await Promise.all([
      this.getVentasPeriodo(startOfDay, now, sucursalIds),
      this.getVentasPeriodo(startOfYesterday, startOfDay, sucursalIds),
      this.getVentasPeriodo(startOfMonth, now, sucursalIds),
      this.getUtilidadPeriodo(startOfMonth, now, sucursalIds),
      this.getVentasCount(startOfDay, now, sucursalIds),
      this.getInventarioValorizado(almacenIds),
      this.getProductosAgotados(almacenIds),
      this.getProductosReorden(almacenIds),
      this.getCxcTotal(sucursalIds),
      this.getCxpTotal(sucursalIds),
      this.getTopProductos(startOfMonth, now, sucursalIds),
      this.getLotesPorCaducar(30, almacenIds),
      this.getUltimasVentas(sucursalIds),
      this.getMermas(startOfDay, endOfDay, almacenIds),
      this.getMermas(startOfMonth, endOfDay, almacenIds),
    ]);

    return {
      ventasDia: { ...ventasDia, ayer: ventasAyer.total },
      // Utilidad real: la del mes menos lo que se mermó (Fase 5, ADR-015).
      ventasMes: { ...ventasMes, utilidad: ventasMesUtilidad, merma: mermasMes.costo, utilidadReal: Math.round((Number(ventasMesUtilidad) - mermasMes.costo) * 100) / 100 },
      mermasDia,
      mermasMes,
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
      alertas: await this.getAlertas(sucursalIds, almacenIds),
    };
  }

  private async getVentasPeriodo(inicio: Date, fin: Date, sucursalIds: number[] | null) {
    const where: any = { createdAt: { gte: inicio, lte: fin }, estatus: 'COMPLETADA' };
    this.tenantScope.applyScope(where, sucursalIds);
    const result = await this.prisma.venta.aggregate({
      where,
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

  private async getVentasCount(inicio: Date, fin: Date, sucursalIds: number[] | null) {
    const where: any = { createdAt: { gte: inicio, lte: fin }, estatus: 'COMPLETADA' };
    this.tenantScope.applyScope(where, sucursalIds);
    return this.prisma.venta.count({ where });
  }

  private async getInventarioValorizado(almacenIds: number[] | null) {
    const where: any = { existenciaActual: { gt: 0 } };
    this.tenantScope.applyScope(where, almacenIds, 'almacenId');
    const inventario = await this.prisma.inventario.findMany({
      where,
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

  private async getProductosAgotados(almacenIds: number[] | null) {
    const where: any = {
      existenciaActual: { lte: this.prisma.inventario.fields.existenciaMinima },
      existenciaMinima: { gt: 0 },
    };
    this.tenantScope.applyScope(where, almacenIds, 'almacenId');
    return this.prisma.inventario.count({ where });
  }

  private async getProductosReorden(almacenIds: number[] | null) {
    const where: any = {
      existenciaActual: { lte: this.prisma.inventario.fields.puntoReorden },
      puntoReorden: { gt: 0 },
    };
    this.tenantScope.applyScope(where, almacenIds, 'almacenId');
    return this.prisma.inventario.count({ where });
  }

  private async getCxcTotal(sucursalIds: number[] | null) {
    const where: any = { estatus: { in: ['PENDIENTE', 'VENCIDA'] } };
    if (sucursalIds !== null) where.venta = { sucursalId: { in: sucursalIds } };
    const result = await this.prisma.cuentaCobrar.aggregate({
      where,
      _sum: { saldoPendiente: true },
      _count: true,
    });
    return { total: result._sum.saldoPendiente || 0, count: result._count };
  }

  // CuentaPagar.sucursalId (agregado en ADR-007) es nullable — filas viejas o
  // facturas OCR de un usuario sin sucursal se quedan sin atribuir, invisibles
  // para usuarios acotados por tenant (no para usuarios sin tenant).
  private async getCxpTotal(sucursalIds: number[] | null) {
    const where: any = { estatus: { in: ['PENDIENTE', 'VENCIDA'] } };
    this.tenantScope.applyScope(where, sucursalIds);
    const result = await this.prisma.cuentaPagar.aggregate({
      where,
      _sum: { saldoPendiente: true },
      _count: true,
    });
    return { total: result._sum.saldoPendiente || 0, count: result._count };
  }

  private async getTopProductos(inicio: Date, fin: Date, sucursalIds: number[] | null) {
    const where: any = {
      createdAt: { gte: inicio, lte: fin },
      venta: { estatus: 'COMPLETADA', ...(sucursalIds !== null ? { sucursalId: { in: sucursalIds } } : {}) },
    };
    const detalles = await this.prisma.ventaDetalle.groupBy({
      by: ['productoId'],
      where,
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

  private async getLotesPorCaducar(dias: number, almacenIds: number[] | null) {
    const fechaLimite = new Date();
    fechaLimite.setDate(fechaLimite.getDate() + dias);

    const where: any = {
      estatus: 'DISPONIBLE',
      fechaCaducidad: { not: null, lte: fechaLimite },
      cantidadActual: { gt: 0 },
    };
    this.tenantScope.applyScope(where, almacenIds, 'almacenId');
    return this.prisma.productoLote.count({ where });
  }

  /** Costo de lo mermado en [desde, hasta), sin canceladas; y cuánto de eso era evitable. */
  private async getMermas(desde: Date, hasta: Date, almacenIds: number[] | null) {
    const where: any = { estatus: 'ACTIVA', fecha: { gte: desde, lt: hasta } };
    if (almacenIds !== null) where.almacenId = { in: almacenIds };
    const filas = await this.prisma.merma.groupBy({ by: ['motivoId'], where, _sum: { costoTotal: true }, _count: { _all: true } });
    const evitables = new Set(
      (await this.prisma.motivo.findMany({ where: { id: { in: filas.map((f) => f.motivoId) }, evitable: true }, select: { id: true } })).map((m) => m.id),
    );
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return {
      costo: r2(filas.reduce((s, f) => s + Number(f._sum.costoTotal ?? 0), 0)),
      evitable: r2(filas.filter((f) => evitables.has(f.motivoId)).reduce((s, f) => s + Number(f._sum.costoTotal ?? 0), 0)),
      registros: filas.reduce((s, f) => s + f._count._all, 0),
    };
  }

  private async getUtilidadPeriodo(inicio: Date, fin: Date, sucursalIds: number[] | null) {
    const where: any = {
      createdAt: { gte: inicio, lte: fin },
      venta: { estatus: 'COMPLETADA', ...(sucursalIds !== null ? { sucursalId: { in: sucursalIds } } : {}) },
    };
    const result = await this.prisma.ventaDetalle.aggregate({
      where,
      _sum: { utilidad: true },
    });
    return result._sum.utilidad || 0;
  }

  private async getAlertas(sucursalIds: number[] | null, almacenIds: number[] | null) {
    const now = new Date();
    const alertas: any[] = [];

    const solicitudesWhere: any = { estatus: 'PENDIENTE_APROBACION' };
    this.tenantScope.applyScope(solicitudesWhere, sucursalIds);
    const pendientesAprob = await this.prisma.solicitudCompra.count({ where: solicitudesWhere });
    if (pendientesAprob > 0) {
      alertas.push({ tipo: 'warning', mensaje: `${pendientesAprob} solicitudes de compra pendientes de aprobar`, link: '/purchases/requisitions' });
    }

    const productosBajosWhere: any = {
      existenciaActual: { lte: this.prisma.inventario.fields.existenciaMinima },
      existenciaMinima: { gt: 0 },
    };
    this.tenantScope.applyScope(productosBajosWhere, almacenIds, 'almacenId');
    const productosBajos = await this.prisma.inventario.count({ where: productosBajosWhere });
    if (productosBajos > 0) {
      alertas.push({ tipo: 'danger', mensaje: `${productosBajos} productos por debajo del stock mínimo`, link: '/inventory' });
    }

    const lotesWhere: any = { fechaCaducidad: { lte: now }, estatus: 'DISPONIBLE', cantidadActual: { gt: 0 } };
    this.tenantScope.applyScope(lotesWhere, almacenIds, 'almacenId');
    const lotesVencidos = await this.prisma.productoLote.count({ where: lotesWhere });
    if (lotesVencidos > 0) {
      alertas.push({ tipo: 'danger', mensaje: `${lotesVencidos} lotes vencidos sin manejar`, link: '/inventory/lotes' });
    }

    const ocWhere: any = { estatus: { in: ['PENDIENTE_APROBACION', 'APROBADA'] } };
    this.tenantScope.applyScope(ocWhere, sucursalIds);
    const ocPendientes = await this.prisma.ordenCompra.count({ where: ocWhere });
    if (ocPendientes > 0) {
      alertas.push({ tipo: 'info', mensaje: `${ocPendientes} órdenes de compra pendientes`, link: '/purchases/orders' });
    }

    return alertas;
  }

  private async getUltimasVentas(sucursalIds: number[] | null) {
    const where: any = { estatus: 'COMPLETADA' };
    this.tenantScope.applyScope(where, sucursalIds);
    return this.prisma.venta.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { id: true, folio: true, total: true, createdAt: true },
    });
  }
}
