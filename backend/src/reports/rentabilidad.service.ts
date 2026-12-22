import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { aColumna, esDia, hoy, inicioDelDia, sumarDias } from '../common/utils/fechas';

/**
 * Utilidad real: lo vendido menos su costo, menos lo devuelto, menos la merma (Fase 5, ADR-015).
 *
 * La merma no aparece en ninguna factura, pero es costo del periodo: fruta comprada a $18 y
 * vendida a $24 parece dejar 25% hasta que se resta lo que se pudrió. Todo sale del costo
 * PEPS que ya guardan la venta (costoUnitario) y la merma (costoTotal), no de promedios.
 *
 * Importes sin IVA. Las ventas cuentan por su día de tienda; devoluciones y mermas por su
 * fecha. Las ventas se acotan por sucursal y las mermas por almacén del tenant.
 */

const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 1000) / 10 : 0);

export interface RenglonProducto {
  productoId: number;
  vendido: number;
  costo: number;
  devuelto: number;
  costoDevuelto: number;
  merma: number;
  cantidadVendida: number;
  cantidadMerma: number;
}

export interface FilaRentabilidad extends RenglonProducto {
  codigo: string;
  producto: string;
  utilidadBruta: number;
  utilidadReal: number;
  margenBruto: number;
  margenReal: number;
  /** De cada peso de utilidad bruta, cuánto se fue en merma (%). */
  mermaSobreUtilidad: number;
}

/** Junta ventas, devoluciones y mermas por producto y calcula los márgenes. Sin acceso a la base. */
export function calcularRentabilidad(
  ventas: { productoId: number; subtotal: number; utilidad: number; cantidad: number }[],
  devoluciones: { productoId: number; subtotal: number; cantidad: number; costoUnitario: number }[],
  mermas: { productoId: number; costoTotal: number; cantidad: number }[],
  productos: Map<number, { codigo: string; nombre: string }>,
) {
  const por = new Map<number, RenglonProducto>();
  const de = (id: number) => {
    let x = por.get(id);
    if (!x) {
      x = { productoId: id, vendido: 0, costo: 0, devuelto: 0, costoDevuelto: 0, merma: 0, cantidadVendida: 0, cantidadMerma: 0 };
      por.set(id, x);
    }
    return x;
  };
  for (const v of ventas) {
    const x = de(v.productoId);
    x.vendido += v.subtotal;
    x.costo += v.subtotal - v.utilidad;
    x.cantidadVendida += v.cantidad;
  }
  for (const d of devoluciones) {
    const x = de(d.productoId);
    x.devuelto += d.subtotal;
    x.costoDevuelto += d.cantidad * d.costoUnitario;
    x.cantidadVendida -= d.cantidad;
  }
  for (const m of mermas) {
    const x = de(m.productoId);
    x.merma += m.costoTotal;
    x.cantidadMerma += m.cantidad;
  }

  const filas: FilaRentabilidad[] = [...por.values()].map((x) => {
    const neto = x.vendido - x.devuelto;
    const utilidadBruta = neto - (x.costo - x.costoDevuelto);
    const utilidadReal = utilidadBruta - x.merma;
    const p = productos.get(x.productoId);
    return {
      ...x,
      vendido: r2(x.vendido), costo: r2(x.costo), devuelto: r2(x.devuelto), costoDevuelto: r2(x.costoDevuelto),
      merma: r2(x.merma),
      codigo: p?.codigo ?? '', producto: p?.nombre ?? `Producto ${x.productoId}`,
      utilidadBruta: r2(utilidadBruta), utilidadReal: r2(utilidadReal),
      margenBruto: pct(utilidadBruta, neto), margenReal: pct(utilidadReal, neto),
      mermaSobreUtilidad: utilidadBruta > 0 ? pct(x.merma, utilidadBruta) : 0,
    };
  });
  filas.sort((a, b) => a.utilidadReal - b.utilidadReal);

  const suma = (k: keyof FilaRentabilidad) => r2(filas.reduce((s, f) => s + Number(f[k]), 0));
  const ingresos = r2(suma('vendido') - suma('devuelto'));
  const costoVenta = r2(suma('costo') - suma('costoDevuelto'));
  const utilidadBruta = r2(ingresos - costoVenta);
  const merma = suma('merma');
  const utilidadReal = r2(utilidadBruta - merma);
  return {
    resumen: {
      vendido: suma('vendido'), devuelto: suma('devuelto'), ingresos, costoVenta, utilidadBruta, merma, utilidadReal,
      margenBruto: pct(utilidadBruta, ingresos), margenReal: pct(utilidadReal, ingresos),
      mermaSobreUtilidad: utilidadBruta > 0 ? pct(merma, utilidadBruta) : 0,
    },
    porProducto: filas,
  };
}

@Injectable()
export class RentabilidadService {
  constructor(private prisma: PrismaService, private tenantScope: TenantScopeService) {}

  async calcular(query: { fechaInicio?: string; fechaFin?: string }, tenantId?: number | null) {
    const hasta = esDia(query.fechaFin) ? query.fechaFin : hoy();
    const desde = esDia(query.fechaInicio) ? query.fechaInicio : hasta.slice(0, 8) + '01';
    const instantes = { gte: inicioDelDia(desde), lt: inicioDelDia(sumarDias(hasta, 1)) };
    const [sucursalIds, almacenIds] = await Promise.all([
      this.tenantScope.getSucursalIdsForTenant(tenantId),
      this.tenantScope.getAlmacenIdsForTenant(tenantId),
    ]);
    const enSucursal = sucursalIds !== null ? { sucursalId: { in: sucursalIds } } : {};

    const [ventas, devoluciones, mermas] = await Promise.all([
      this.prisma.ventaDetalle.groupBy({
        by: ['productoId'],
        where: { venta: { estatus: 'COMPLETADA', createdAt: instantes, ...enSucursal } },
        _sum: { subtotal: true, utilidad: true, cantidad: true },
      }),
      this.prisma.devolucionDetalle.findMany({
        where: {
          devolucion: {
            estatus: 'COMPLETADA',
            fechaDevolucion: { gte: aColumna(desde), lte: aColumna(hasta) },
            venta: enSucursal,
          },
        },
        select: { productoId: true, subtotal: true, cantidad: true, ventaDetalle: { select: { costoUnitario: true } } },
      }),
      this.prisma.merma.groupBy({
        by: ['productoId'],
        where: { estatus: 'ACTIVA', fecha: instantes, ...(almacenIds !== null ? { almacenId: { in: almacenIds } } : {}) },
        _sum: { costoTotal: true, cantidad: true },
      }),
    ]);

    const ids = [...new Set([...ventas, ...devoluciones, ...mermas].map((x) => x.productoId))];
    const productos = new Map(
      (await this.prisma.producto.findMany({ where: { id: { in: ids } }, select: { id: true, codigoInterno: true, descripcionCorta: true } }))
        .map((p) => [p.id, { codigo: p.codigoInterno ?? '', nombre: p.descripcionCorta }]),
    );

    const out = calcularRentabilidad(
      ventas.map((v) => ({
        productoId: v.productoId, subtotal: Number(v._sum.subtotal ?? 0),
        utilidad: Number(v._sum.utilidad ?? 0), cantidad: Number(v._sum.cantidad ?? 0),
      })),
      devoluciones.map((d) => ({
        productoId: d.productoId, subtotal: Number(d.subtotal), cantidad: Number(d.cantidad),
        costoUnitario: Number(d.ventaDetalle?.costoUnitario ?? 0),
      })),
      mermas.map((m) => ({ productoId: m.productoId, costoTotal: Number(m._sum.costoTotal ?? 0), cantidad: Number(m._sum.cantidad ?? 0) })),
      productos,
    );
    return { desde, hasta, ...out };
  }
}
