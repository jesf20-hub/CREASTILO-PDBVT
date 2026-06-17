import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(private prisma: PrismaService) {}

  async chat(question: string) {
    const q = question.toLowerCase();

    // Ventas del dia
    if (q.includes('venta') && (q.includes('hoy') || q.includes('dia'))) {
      const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
      const ventas = await this.prisma.venta.aggregate({
        where: { createdAt: { gte: hoy }, estatus: 'COMPLETADA' },
        _sum: { total: true }, _count: true,
      });
      return { type: 'data', answer: `Hoy se han realizado ${ventas._count} ventas por un total de $${Number(ventas._sum.total || 0).toFixed(2)}`, data: { ventas: ventas._count, total: Number(ventas._sum.total || 0) } };
    }

    // Ventas del mes
    if (q.includes('venta') && q.includes('mes')) {
      const inicio = new Date(); inicio.setDate(1); inicio.setHours(0, 0, 0, 0);
      const ventas = await this.prisma.venta.aggregate({
        where: { createdAt: { gte: inicio }, estatus: 'COMPLETADA' },
        _sum: { total: true }, _count: true,
      });
      return { type: 'data', answer: `Este mes van ${ventas._count} ventas por $${Number(ventas._sum.total || 0).toFixed(2)}`, data: { ventas: ventas._count, total: Number(ventas._sum.total || 0) } };
    }

    // Mejor cliente
    if (q.includes('mejor cliente') || q.includes('top cliente')) {
      const ventas = await this.prisma.venta.groupBy({
        by: ['clienteId'], where: { estatus: 'COMPLETADA' },
        _sum: { total: true }, orderBy: { _sum: { total: 'desc' } }, take: 1,
      });
      if (ventas[0]?.clienteId) {
        const c = await this.prisma.cliente.findUnique({ where: { id: ventas[0].clienteId } });
        return { type: 'data', answer: `El mejor cliente es ${c?.razonSocial || 'Mostrador'} con $${Number(ventas[0]._sum.total || 0).toFixed(2)} en compras`, data: { cliente: c?.razonSocial, total: Number(ventas[0]._sum.total || 0) } };
      }
      return { type: 'text', answer: 'Aun no hay datos de ventas suficientes.' };
    }

    // Productos agotados
    if (q.includes('agotado') || q.includes('sin stock') || q.includes('sin existencia')) {
      const agotados = await this.prisma.inventario.count({ where: { existenciaActual: 0 } });
      return { type: 'data', answer: `Hay ${agotados} productos agotados en el inventario.`, data: { agotados } };
    }

    // Productos bajo reorden
    if (q.includes('reorden') || q.includes('punto reorden')) {
      const bajo = await this.prisma.inventario.count({ where: { existenciaActual: { lte: this.prisma.inventario.fields.existenciaMinima } } });
      return { type: 'data', answer: `Hay ${bajo} productos bajo el punto de reorden.`, data: { bajoReorden: bajo } };
    }

    // CxC pendiente
    if (q.includes('cobrar') || q.includes('cxc') || q.includes('cuentas por cobrar')) {
      const cxc = await this.prisma.cuentaCobrar.aggregate({ where: { estatus: 'PENDIENTE' }, _sum: { saldoPendiente: true } });
      return { type: 'data', answer: `El saldo pendiente por cobrar es de $${Number(cxc._sum.saldoPendiente || 0).toFixed(2)}`, data: { saldo: Number(cxc._sum.saldoPendiente || 0) } };
    }

    // CxP pendiente
    if (q.includes('pagar') || q.includes('cxp') || q.includes('cuentas por pagar')) {
      const cxp = await this.prisma.cuentaPagar.aggregate({ where: { estatus: 'PENDIENTE' }, _sum: { saldoPendiente: true } });
      return { type: 'data', answer: `El saldo pendiente por pagar es de $${Number(cxp._sum.saldoPendiente || 0).toFixed(2)}`, data: { saldo: Number(cxp._sum.saldoPendiente || 0) } };
    }

    // Utilidad del mes
    if (q.includes('utilidad') || q.includes('ganancia')) {
      const inicio = new Date(); inicio.setDate(1); inicio.setHours(0, 0, 0, 0);
      const detalles = await this.prisma.ventaDetalle.findMany({
        where: { venta: { createdAt: { gte: inicio }, estatus: 'COMPLETADA' } },
        select: { utilidad: true },
      });
      const utilidad = detalles.reduce((s, d) => s + Number(d.utilidad || 0), 0);
      return { type: 'data', answer: `La utilidad de este mes es de $${utilidad.toFixed(2)}`, data: { utilidad } };
    }

    // Help / default
    return {
      type: 'help',
      answer: 'Puedes preguntarme: "ventas de hoy", "ventas del mes", "mejor cliente", "productos agotados", "productos bajo reorden", "cuentas por cobrar", "cuentas por pagar", "utilidad del mes"',
    };
  }
}
