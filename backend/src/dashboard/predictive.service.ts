import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PredictiveService {
  constructor(private prisma: PrismaService) {}

  async predictSales() {
    const sales = await this.prisma.venta.groupBy({
      by: ['createdAt'],
      _sum: { total: true },
      where: {
        estatus: 'COMPLETADA',
        createdAt: { gte: new Date(Date.now() - 180 * 86400000) },
      },
      orderBy: { createdAt: 'asc' },
    });

    const monthly: Record<string, { total: number; count: number }> = {};
    for (const s of sales) {
      const key = `${s.createdAt.getFullYear()}-${(s.createdAt.getMonth() + 1).toString().padStart(2, '0')}`;
      if (!monthly[key]) monthly[key] = { total: 0, count: 0 };
      monthly[key].total += Number(s._sum.total || 0);
      monthly[key].count++;
    }

    const data = Object.entries(monthly).map(([k, v]) => ({ month: k, total: v.total }));
    const last3 = data.slice(-3);
    const avg = last3.reduce((s, d) => s + d.total, 0) / last3.length;
    const trend =
      data.length >= 2
        ? ((data[data.length - 1].total - data[0].total) / data[0].total) * 100
        : 0;
    const prediction = avg * (1 + trend / 200);

    return {
      historico: data,
      promedio3Meses: Math.round(avg),
      tendencia: Math.round(trend),
      prediccionProximoMes: Math.round(prediction),
      confianza: 'MEDIA',
    };
  }

  async predictStock() {
    const top = await this.prisma.ventaDetalle.groupBy({
      by: ['productoId'],
      _sum: { cantidad: true },
      orderBy: { _sum: { cantidad: 'desc' } },
      take: 10,
    });

    const result = [];
    for (const t of top) {
      const p = await this.prisma.producto.findUnique({
        where: { id: t.productoId },
        include: { inventario: { where: { almacenId: 1 } } },
      });
      if (!p) continue;

      const stock = Number(p.inventario[0]?.existenciaActual || 0);
      const vendido = Number(t._sum.cantidad || 0);
      const diario = vendido / 90;
      const diasHastaAgotar = diario > 0 ? Math.round(stock / diario) : 999;

      result.push({
        producto: p.descripcionCorta,
        stock,
        ventaPromedioDiaria: Math.round(diario * 100) / 100,
        diasHastaAgotar,
        urgencia:
          diasHastaAgotar < 7
            ? 'CRITICA'
            : diasHastaAgotar < 30
              ? 'ALTA'
              : diasHastaAgotar < 60
                ? 'MEDIA'
                : 'BAJA',
      });
    }

    return result.sort((a, b) => a.diasHastaAgotar - b.diasHastaAgotar);
  }
}
