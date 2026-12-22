import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { esDia, hoy, inicioDelDia, sumarDias } from '../common/utils/fechas';

/**
 * [desde, hasta] en días de la tienda. Antes se usaban días UTC y lo vendido en la tarde
 * caía en el día siguiente (ADR-014). Una fecha mal escrita se ignora.
 */
function rangoNegocio(desde?: string, hasta?: string) {
  const d = esDia(desde) ? desde : undefined;
  const h = esDia(hasta) ? hasta : undefined;
  if (!d && !h) return undefined;
  return { ...(d ? { gte: inicioDelDia(d) } : {}), ...(h ? { lt: inicioDelDia(sumarDias(h, 1)) } : {}) };
}

@Injectable()
export class ReportsService {
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
  ) {}

  async inventoryReport(query: { almacenId?: number; filtro?: string }, tenantId?: number | null) {
    const almacenIds = await this.tenantScope.getAlmacenIdsForTenant(tenantId);
    const where: any = {};
    if (query.almacenId) {
      if (almacenIds !== null && !almacenIds.includes(Number(query.almacenId))) return [];
      where.almacenId = query.almacenId;
    } else {
      this.tenantScope.applyScope(where, almacenIds, 'almacenId');
    }
    if (query.filtro === 'agotados') {
      where.existenciaActual = 0;
    } else if (query.filtro === 'bajo_stock') {
      where.existenciaActual = { lte: this.prisma.inventario.fields.existenciaMinima };
    }

    const data = await this.prisma.inventario.findMany({
      where,
      include: {
        producto: { include: { categoria: true, unidadMedida: true, marca: true } },
        almacen: true,
      },
      orderBy: { existenciaActual: 'asc' },
    });

    return data;
  }

  async salesReport(query: { fechaInicio?: string; fechaFin?: string; clienteId?: number; productoId?: number; categoriaId?: number }, tenantId?: number | null) {
    const where: any = {
      estatus: 'COMPLETADA',
    };

    const rango = rangoNegocio(query.fechaInicio, query.fechaFin);
    if (rango) where.createdAt = rango;

    if (query.clienteId) where.clienteId = query.clienteId;
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    this.tenantScope.applyScope(where, sucursalIds);

    const ventas = await this.prisma.venta.findMany({
      where,
      include: {
        detalles: {
          include: { producto: { select: { id: true, descripcionCorta: true, categoriaId: true } } },
        },
        cliente: { select: { id: true, razonSocial: true } },
        vendedor: { select: { id: true, nombre: true, apellidos: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    let filtered = ventas;
    if (query.productoId) {
      filtered = ventas.filter((v) => v.detalles.some((d) => d.productoId === query.productoId));
    }
    if (query.categoriaId) {
      filtered = ventas.filter((v) => v.detalles.some((d) => d.producto.categoriaId === query.categoriaId));
    }

    const totalVentas = filtered.reduce((sum, v) => sum + Number(v.total), 0);
    const totalUtilidad = filtered.reduce((sum, v) =>
      sum + v.detalles.reduce((s, d) => s + Number(d.utilidad || 0), 0), 0);

    return { ventas: filtered, totalVentas, totalUtilidad, totalRegistros: filtered.length };
  }

  async purchasesReport(query: { fechaInicio?: string; fechaFin?: string; proveedorId?: number }, tenantId?: number | null) {
    const where: any = {};

    const rango = rangoNegocio(query.fechaInicio, query.fechaFin);
    if (rango) where.createdAt = rango;
    if (query.proveedorId) where.proveedorId = query.proveedorId;
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    this.tenantScope.applyScope(where, sucursalIds);

    const ordenes = await this.prisma.ordenCompra.findMany({
      where,
      include: {
        proveedor: { select: { id: true, razonSocial: true } },
        detalles: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const totalCompras = ordenes.reduce((sum, o) => sum + Number(o.total), 0);
    return { ordenes, totalCompras, totalRegistros: ordenes.length };
  }

  async topProducts(fechaInicio?: string, fechaFin?: string, limit = 10, tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where: any = {
      venta: { estatus: 'COMPLETADA', ...(sucursalIds !== null ? { sucursalId: { in: sucursalIds } } : {}) },
    };

    const rango = rangoNegocio(fechaInicio, fechaFin);
    if (rango) where.createdAt = rango;

    const detalles = await this.prisma.ventaDetalle.groupBy({
      by: ['productoId'],
      where,
      _sum: { cantidad: true, total: true, utilidad: true },
      orderBy: { _sum: { cantidad: 'desc' } },
      take: limit,
    });

    const productos = await Promise.all(
      detalles.map(async (d) => {
        const p = await this.prisma.producto.findUnique({
          where: { id: d.productoId },
          select: { id: true, descripcionCorta: true, codigoInterno: true },
        });
        return { ...p, cantidadVendida: d._sum.cantidad, totalVentas: d._sum.total, utilidad: d._sum.utilidad };
      }),
    );

    return productos;
  }

  // ==================== REPORTES FINANCIEROS ====================

  async incomeStatement(periodoId: number) {
    const periodo = await this.prisma.periodoContable.findUnique({
      where: { id: periodoId },
    });
    if (!periodo) throw new Error('Periodo no encontrado');

    const cuentasIngreso = await this.prisma.cuentaContable.findMany({
      where: { tipo: { in: ['INGRESO', 'COSTO', 'GASTO'] }, esDetalle: true },
    });
    const cuentaIds = cuentasIngreso.map((c) => c.id);

    const movimientos = await this.prisma.movimientoPoliza.findMany({
      where: {
        cuentaId: { in: cuentaIds },
        poliza: { periodoId, estatus: 'APLICADA' },
      },
      include: { cuenta: true },
    });

    const data: Record<string, { cuenta: string; codigo: string; tipo: string; monto: number }> = {};
    for (const m of movimientos) {
      const key = m.cuenta.codigo;
      if (!data[key]) {
        data[key] = {
          cuenta: m.cuenta.nombre,
          codigo: m.cuenta.codigo,
          tipo: m.cuenta.tipo,
          monto: 0,
        };
      }
      if (m.cuenta.naturaleza === 'ACREEDORA') {
        data[key].monto += Number(m.haber) - Number(m.debe);
      } else {
        data[key].monto += Number(m.debe) - Number(m.haber);
      }
    }

    const ingresos = Object.values(data).filter((d) => d.tipo === 'INGRESO');
    const costos = Object.values(data).filter((d) => d.tipo === 'COSTO');
    const gastos = Object.values(data).filter((d) => d.tipo === 'GASTO');

    const totalIngresos = ingresos.reduce((s, d) => s + d.monto, 0);
    const totalCostos = costos.reduce((s, d) => s + d.monto, 0);
    const totalGastos = gastos.reduce((s, d) => s + d.monto, 0);

    const utilidadBruta = totalIngresos - Math.abs(totalCostos);
    const utilidadOperacion = utilidadBruta - Math.abs(totalGastos);

    return {
      periodo: periodo.nombre,
      ingresos: { cuentas: ingresos, total: totalIngresos },
      costos: { cuentas: costos, total: Math.abs(totalCostos) },
      utilidadBruta,
      gastos: { cuentas: gastos, total: Math.abs(totalGastos) },
      utilidadNeta: utilidadOperacion,
    };
  }

  async balanceSheet(periodoId: number) {
    const periodo = await this.prisma.periodoContable.findUnique({
      where: { id: periodoId },
    });
    if (!periodo) throw new Error('Periodo no encontrado');

    const cuentas = await this.prisma.cuentaContable.findMany({
      where: { tipo: { in: ['ACTIVO', 'PASIVO', 'CAPITAL'] }, esDetalle: true },
    });
    const cuentaIds = cuentas.map((c) => c.id);

    const periodosAnteriores = await this.prisma.periodoContable.findMany({
      where: {
        OR: [
          { ejercicio: { lt: periodo.ejercicio } },
          { ejercicio: periodo.ejercicio, mes: { lte: periodo.mes } },
        ],
      },
      select: { id: true },
    });
    const periodoIds = periodosAnteriores.map((p) => p.id);

    const movimientos = await this.prisma.movimientoPoliza.findMany({
      where: {
        cuentaId: { in: cuentaIds },
        poliza: { periodoId: { in: periodoIds }, estatus: 'APLICADA' },
      },
      include: { cuenta: { select: { id: true, codigo: true, nombre: true, tipo: true, naturaleza: true } } },
    });

    const data: Record<number, { codigo: string; nombre: string; tipo: string; naturaleza: string; monto: number }> = {};
    for (const c of cuentas) {
      data[c.id] = {
        codigo: c.codigo,
        nombre: c.nombre,
        tipo: c.tipo,
        naturaleza: c.naturaleza,
        monto: Number(c.saldoInicial) || 0,
      };
    }

    for (const m of movimientos) {
      const d = data[m.cuenta.id];
      if (!d) continue;
      const factor = d.naturaleza === 'ACREEDORA' ? -1 : 1;
      d.monto += factor * (Number(m.debe) - Number(m.haber));
    }

    const activos = Object.values(data).filter((d) => d.tipo === 'ACTIVO');
    const pasivos = Object.values(data).filter((d) => d.tipo === 'PASIVO');
    const capital = Object.values(data).filter((d) => d.tipo === 'CAPITAL');

    const totalActivo = activos.reduce((s, d) => s + d.monto, 0);
    const totalPasivo = pasivos.reduce((s, d) => s + d.monto, 0);
    const totalCapital = capital.reduce((s, d) => s + d.monto, 0);

    return {
      periodo: periodo.nombre,
      activo: { cuentas: activos, total: totalActivo },
      pasivo: { cuentas: pasivos, total: totalPasivo },
      capital: { cuentas: capital, total: totalCapital },
      balanceado: Math.abs(totalActivo - (totalPasivo + totalCapital)) < 0.01,
    };
  }

  async cashFlow(periodoId: number) {
    const periodo = await this.prisma.periodoContable.findUnique({
      where: { id: periodoId },
    });
    if (!periodo) throw new Error('Periodo no encontrado');

    const cuentasEfectivo = await this.prisma.cuentaContable.findMany({
      where: {
        codigo: { in: ['111-001', '111-002'] },
      },
    });

    if (cuentasEfectivo.length === 0) {
      return {
        periodo: periodo.nombre,
        saldoInicial: 0,
        entradas: [],
        salidas: [],
        totalEntradas: 0,
        totalSalidas: 0,
        saldoFinal: 0,
        message: 'No se encontraron cuentas de efectivo',
      };
    }

    const cuentaIds = cuentasEfectivo.map((c) => c.id);

    const movimientos = await this.prisma.movimientoPoliza.findMany({
      where: {
        cuentaId: { in: cuentaIds },
        poliza: { periodoId, estatus: 'APLICADA' },
      },
      include: {
        poliza: { select: { folio: true, concepto: true, fecha: true } },
        cuenta: { select: { nombre: true } },
      },
      orderBy: { poliza: { fecha: 'asc' } },
    });

    const entradas: any[] = [];
    const salidas: any[] = [];
    let saldo = 0;

    for (const m of movimientos) {
      const monto = Number(m.debe) - Number(m.haber);
      if (monto > 0) {
        entradas.push({ poliza: m.poliza.folio, cuenta: m.cuenta.nombre, concepto: m.poliza.concepto, monto });
      } else {
        salidas.push({ poliza: m.poliza.folio, cuenta: m.cuenta.nombre, concepto: m.poliza.concepto, monto: Math.abs(monto) });
      }
      saldo += monto;
    }

    return {
      periodo: periodo.nombre,
      saldoInicial: 0,
      entradas,
      salidas,
      totalEntradas: entradas.reduce((s, e) => s + e.monto, 0),
      totalSalidas: salidas.reduce((s, e) => s + e.monto, 0),
      saldoFinal: saldo,
    };
  }

  // ==================== REPORTES ADICIONALES ====================

  async clientProfitability(tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where: any = { estatus: 'COMPLETADA' };
    this.tenantScope.applyScope(where, sucursalIds);

    const ventas = await this.prisma.venta.findMany({
      where,
      include: { cliente: true, detalles: { select: { utilidad: true, total: true, cantidad: true } } },
    });

    const map: Record<number, { cliente: string; ventas: number; total: number; utilidad: number }> = {};
    for (const v of ventas) {
      const key = v.clienteId || 0;
      const name = v.cliente?.razonSocial || 'PUBLICO GENERAL';
      if (!map[key]) map[key] = { cliente: name, ventas: 0, total: 0, utilidad: 0 };
      map[key].ventas++;
      map[key].total += Number(v.total);
      map[key].utilidad += v.detalles.reduce((s, d) => s + Number(d.utilidad || 0), 0);
    }
    return Object.values(map).sort((a, b) => b.utilidad - a.utilidad);
  }

  async inventoryRotation(tenantId?: number | null) {
    const [almacenIds, sucursalIds] = await Promise.all([
      this.tenantScope.getAlmacenIdsForTenant(tenantId),
      this.tenantScope.getSucursalIdsForTenant(tenantId),
    ]);
    const where: any = { existenciaActual: { gt: 0 } };
    this.tenantScope.applyScope(where, almacenIds, 'almacenId');

    const inventario = await this.prisma.inventario.findMany({
      where,
      include: { producto: { include: { categoria: true } } },
      take: 100,
    });

    const result = [];
    for (const inv of inventario) {
      const ventas = await this.prisma.ventaDetalle.aggregate({
        where: {
          productoId: inv.productoId,
          // Antes sumaba todo lo vendido y lo dividía entre 90 días (ADR-014).
          createdAt: { gte: inicioDelDia(sumarDias(hoy(), -90)) },
          venta: { estatus: 'COMPLETADA', ...(sucursalIds !== null ? { sucursalId: { in: sucursalIds } } : {}) },
        },
        _sum: { cantidad: true },
      });

      const vendido = Number(ventas._sum.cantidad || 0);
      const dias = 90;
      const prom = vendido / dias;
      const diasInv = prom > 0 ? Number(inv.existenciaActual) / prom : 999;

      result.push({
        producto: inv.producto.descripcionCorta,
        categoria: inv.producto.categoria?.nombre,
        existencia: Number(inv.existenciaActual),
        vendido90dias: vendido,
        promedioDiario: Math.round(prom * 100) / 100,
        diasInventario: Math.round(diasInv),
      });
    }
    return result.sort((a, b) => a.diasInventario - b.diasInventario);
  }

  async salesByCategory(query: { fechaInicio?: string; fechaFin?: string }, tenantId?: number | null) {
    const whereVenta: any = { estatus: 'COMPLETADA' };
    const rango = rangoNegocio(query.fechaInicio, query.fechaFin);
    if (rango) whereVenta.createdAt = rango;
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    this.tenantScope.applyScope(whereVenta, sucursalIds);

    const detalles = await this.prisma.ventaDetalle.findMany({
      where: { venta: whereVenta },
      include: { producto: { include: { categoria: true } } },
    });

    const cats: Record<number, { categoria: string; cantidad: number; total: number; utilidad: number }> = {};
    for (const d of detalles) {
      const cid = d.producto.categoriaId || 0;
      const name = d.producto.categoria?.nombre || 'Sin categoria';
      if (!cats[cid]) cats[cid] = { categoria: name, cantidad: 0, total: 0, utilidad: 0 };
      cats[cid].cantidad += Number(d.cantidad);
      cats[cid].total += Number(d.total);
      cats[cid].utilidad += Number(d.utilidad || 0);
    }
    return Object.values(cats).sort((a, b) => b.total - a.total);
  }

  async monthlySales(ejercicio: number, tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const result = [];
    for (let mes = 1; mes <= 12; mes++) {
      const inicio = new Date(ejercicio, mes - 1, 1);
      const fin = new Date(ejercicio, mes, 0, 23, 59, 59);

      const where: any = { estatus: 'COMPLETADA', createdAt: { gte: inicio, lte: fin } };
      this.tenantScope.applyScope(where, sucursalIds);
      const agg = await this.prisma.venta.aggregate({
        where,
        _sum: { total: true }, _count: true,
      });

      result.push({ mes, ventas: agg._count, total: Number(agg._sum.total || 0) });
    }
    return result;
  }
}
