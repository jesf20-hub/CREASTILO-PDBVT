import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private anthropic: Anthropic | null = null;
  private anthropicChecked = false;

  constructor(private prisma: PrismaService) {}

  /** Cliente Anthropic si hay ANTHROPIC_API_KEY configurada; null si no (fallback a "no entendí"). */
  private getAnthropicClient(): Anthropic | null {
    if (this.anthropicChecked) return this.anthropic;
    this.anthropicChecked = true;

    if (!process.env.ANTHROPIC_API_KEY) {
      this.logger.warn('ANTHROPIC_API_KEY no configurada — las preguntas fuera de las reglas conocidas no tendrán respuesta de IA real.');
      return null;
    }
    this.anthropic = new Anthropic();
    return this.anthropic;
  }

  /**
   * Pregunta libre no cubierta por las reglas: se responde con Claude, dándole
   * un snapshot de métricas reales del negocio para que no invente cifras.
   */
  private async chatWithClaude(question: string): Promise<{ type: string; answer: string }> {
    const client = this.getAnthropicClient();
    if (!client) {
      return {
        type: 'help',
        answer: 'Puedes preguntarme: "ventas de hoy", "ventas del mes", "mejor cliente", "productos agotados", "productos bajo reorden", "cuentas por cobrar", "cuentas por pagar", "utilidad del mes"',
      };
    }

    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const inicioMes = new Date(); inicioMes.setDate(1); inicioMes.setHours(0, 0, 0, 0);
    const [ventasHoy, ventasMes, agotados, cxc, cxp] = await Promise.all([
      this.prisma.venta.aggregate({ where: { createdAt: { gte: hoy }, estatus: 'COMPLETADA' }, _sum: { total: true }, _count: true }),
      this.prisma.venta.aggregate({ where: { createdAt: { gte: inicioMes }, estatus: 'COMPLETADA' }, _sum: { total: true }, _count: true }),
      this.prisma.inventario.count({ where: { existenciaActual: 0 } }),
      this.prisma.cuentaCobrar.aggregate({ where: { estatus: 'PENDIENTE' }, _sum: { saldoPendiente: true } }),
      this.prisma.cuentaPagar.aggregate({ where: { estatus: 'PENDIENTE' }, _sum: { saldoPendiente: true } }),
    ]);

    const contexto = `Eres el asistente de un ERP de abarrotes al mayoreo (México). Responde en español, breve y directo.
Datos actuales del negocio (no inventes otras cifras, usa solo estas si son relevantes):
- Ventas hoy: ${ventasHoy._count} ventas, $${Number(ventasHoy._sum.total || 0).toFixed(2)}
- Ventas del mes: ${ventasMes._count} ventas, $${Number(ventasMes._sum.total || 0).toFixed(2)}
- Productos agotados: ${agotados}
- Cuentas por cobrar pendientes: $${Number(cxc._sum.saldoPendiente || 0).toFixed(2)}
- Cuentas por pagar pendientes: $${Number(cxp._sum.saldoPendiente || 0).toFixed(2)}
Si la pregunta no se puede responder con estos datos, dilo claramente y sugiere qué reporte del sistema consultar.`;

    try {
      const response = await client.messages.create({
        model: 'claude-opus-5',
        max_tokens: 500,
        thinking: { type: 'disabled' },
        output_config: { effort: 'low' },
        system: contexto,
        messages: [{ role: 'user', content: question }],
      });

      if (response.stop_reason === 'refusal') {
        return { type: 'text', answer: 'No puedo responder esa pregunta.' };
      }

      const textBlock = response.content.find((b): b is Anthropic.TextBlock => b.type === 'text');
      return { type: 'ai', answer: textBlock?.text || 'No obtuve respuesta.' };
    } catch (err: any) {
      this.logger.error(`Error consultando Claude: ${err.message}`);
      return { type: 'error', answer: 'Ocurrió un error consultando el asistente de IA. Intenta de nuevo.' };
    }
  }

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

    // Ninguna regla coincidió — responder con Claude si hay API key, o mostrar ayuda si no
    return this.chatWithClaude(question);
  }
}
