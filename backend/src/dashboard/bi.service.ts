import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class BiService {
  constructor(private prisma: PrismaService) {}

  async executiveDashboard() {
    const now = new Date();
    const inicioDia = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const inicioMes = new Date(now.getFullYear(), now.getMonth(), 1);
    const inicioAno = new Date(now.getFullYear(), 0, 1);

    const [ventasDia, ventasMes, ventasAno, clientesNuevosMes, productosCount,
      inventarioValor, cxcTotal, cxpTotal, oportunidadesPipeline] = await Promise.all([
      this.prisma.venta.aggregate({ where: { estatus: 'COMPLETADA', createdAt: { gte: inicioDia } }, _sum: { total: true }, _count: true }),
      this.prisma.venta.aggregate({ where: { estatus: 'COMPLETADA', createdAt: { gte: inicioMes } }, _sum: { total: true }, _count: true }),
      this.prisma.venta.aggregate({ where: { estatus: 'COMPLETADA', createdAt: { gte: inicioAno } }, _sum: { total: true }, _count: true }),
      this.prisma.cliente.count({ where: { createdAt: { gte: inicioMes } } }),
      this.prisma.producto.count({ where: { estatus: 'ACTIVO' } }),
      this.prisma.inventario.aggregate({ _sum: { existenciaActual: true } }),
      this.prisma.cuentaCobrar.aggregate({ where: { estatus: 'PENDIENTE' }, _sum: { saldoPendiente: true } }),
      this.prisma.cuentaPagar.aggregate({ where: { estatus: 'PENDIENTE' }, _sum: { saldoPendiente: true } }),
      this.prisma.oportunidad.aggregate({
        where: { etapa: { notIn: ['CERRADA_GANADA', 'CERRADA_PERDIDA'] } },
        _sum: { valorEstimado: true }, _count: true,
      }),
    ]);

    return {
      ventas: {
        hoy: { monto: Number(ventasDia._sum.total || 0), operaciones: ventasDia._count },
        mes: { monto: Number(ventasMes._sum.total || 0), operaciones: ventasMes._count },
        ano: { monto: Number(ventasAno._sum.total || 0), operaciones: ventasAno._count },
      },
      clientes: { total: await this.prisma.cliente.count(), nuevosMes: clientesNuevosMes },
      productos: { totalActivos: productosCount },
      inventario: { unidades: Number(inventarioValor._sum.existenciaActual || 0) },
      financiero: {
        cxc: Number(cxcTotal._sum.saldoPendiente || 0),
        cxp: Number(cxpTotal._sum.saldoPendiente || 0),
      },
      pipeline: { activas: oportunidadesPipeline._count, valor: Number(oportunidadesPipeline._sum.valorEstimado || 0) },
    };
  }

  async trends(type: string, periodos: number = 12) {
    const now = new Date();
    const data: any[] = [];

    for (let i = periodos - 1; i >= 0; i--) {
      const inicio = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const fin = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59);

      const ventas = await this.prisma.venta.aggregate({
        where: { estatus: 'COMPLETADA', createdAt: { gte: inicio, lte: fin } },
        _sum: { total: true }, _count: true,
      });

      data.push({
        periodo: `${inicio.getFullYear()}-${(inicio.getMonth() + 1).toString().padStart(2, '0')}`,
        ventas: ventas._count,
        total: Number(ventas._sum.total || 0),
      });
    }

    const promedio = data.reduce((s, d) => s + d.total, 0) / data.length;
    const tendencia = data.length >= 2 ? (data[data.length - 1].total - data[0].total) / data[0].total * 100 : 0;

    return { type, data, promedio: Math.round(promedio * 100) / 100, tendencia: Math.round(tendencia * 100) / 100 };
  }

  async alertas() {
    const [agotados, porReorden, lotesPorCaducar, polizasSinAplicar, oportunidadesSinActividad] = await Promise.all([
      this.prisma.inventario.findMany({
        where: { existenciaActual: 0 },
        include: { producto: { select: { descripcionCorta: true } } },
        take: 10,
      }),
      this.prisma.inventario.findMany({
        where: { existenciaActual: { lte: this.prisma.inventario.fields.puntoReorden } },
        include: { producto: { select: { descripcionCorta: true } } },
        take: 10,
      }),
      this.prisma.productoLote.count({
        where: { cantidadActual: { gt: 0 }, fechaCaducidad: { lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) } },
      }),
      this.prisma.poliza.count({ where: { estatus: 'BORRADOR' } }),
      this.prisma.oportunidad.findMany({
        where: { etapa: { notIn: ['CERRADA_GANADA', 'CERRADA_PERDIDA'] }, updatedAt: { lte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
        select: { nombre: true, cliente: { select: { razonSocial: true } } },
        take: 5,
      }),
    ]);

    return [
      { tipo: 'agotados', severidad: 'critical', mensaje: `${agotados.length} productos sin existencia`, detalles: agotados.map((a) => a.producto.descripcionCorta) },
      { tipo: 'reorden', severidad: 'warning', mensaje: `${porReorden.length} productos bajo punto de reorden`, detalles: porReorden.map((a) => a.producto.descripcionCorta) },
      { tipo: 'caducidad', severidad: 'warning', mensaje: `${lotesPorCaducar} lotes proximos a caducar` },
      { tipo: 'polizas', severidad: 'info', mensaje: `${polizasSinAplicar} polizas pendientes de aplicar` },
      { tipo: 'oportunidades_inactivas', severidad: 'warning', mensaje: `${oportunidadesSinActividad.length} oportunidades sin actividad en 7 dias` },
    ];
  }
}
