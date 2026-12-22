import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as Twilio from 'twilio';

@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name);
  private twilioClient: Twilio.Twilio | null = null;
  private twilioChecked = false;

  constructor(private prisma: PrismaService) {}

  /** Cliente Twilio a partir de env vars. Devuelve null si no está configurado (fallback a link wa.me). */
  private getTwilioClient(): Twilio.Twilio | null {
    if (this.twilioChecked) return this.twilioClient;
    this.twilioChecked = true;

    const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM } = process.env;
    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_WHATSAPP_FROM) {
      this.logger.warn('Twilio no configurado (faltan TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_WHATSAPP_FROM en .env) — se generará solo un link wa.me (modo simulado)');
      return null;
    }

    this.twilioClient = Twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
    return this.twilioClient;
  }

  private async sendMessage(phone: string, message: string) {
    const waNumber = `52${phone.replace(/\D/g, '')}`;
    const client = this.getTwilioClient();

    if (!client) {
      const url = `https://api.whatsapp.com/send?phone=${waNumber}&text=${encodeURIComponent(message)}`;
      this.logger.log(`WhatsApp link generado (simulado): ${waNumber}`);
      return {
        success: true,
        mode: 'SIMULATED' as const,
        waLink: url,
        phone: waNumber,
        message: 'Envio simulado. Configura TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_WHATSAPP_FROM para enviar mensajes reales.',
      };
    }

    try {
      const result = await client.messages.create({
        from: `whatsapp:${process.env.TWILIO_WHATSAPP_FROM}`,
        to: `whatsapp:+${waNumber}`,
        body: message,
      });
      this.logger.log(`WhatsApp enviado a ${waNumber} (sid=${result.sid})`);
      return { success: true, mode: 'TWILIO' as const, phone: waNumber, sid: result.sid, status: result.status };
    } catch (err: any) {
      this.logger.error(`Error enviando WhatsApp a ${waNumber}: ${err.message}`);
      return { success: false, mode: 'TWILIO' as const, phone: waNumber, error: err.message };
    }
  }

  async enviarFactura(ventaId: number) {
    const venta = await this.prisma.venta.findUnique({
      where: { id: ventaId },
      include: { cliente: true, cfdiComplemento: { select: { uuid: true }, take: 1, orderBy: { id: 'desc' } } },
    });
    if (!venta?.cliente?.contactoTelefono) throw new Error('Cliente sin telefono');

    const msg = `🧾 *FACTURA ELECTRONICA*\n\n` +
      `Folio: ${venta.folio}\n` +
      `Total: $${Number(venta.total).toFixed(2)}\n` +
      `Fecha: ${new Date(venta.createdAt).toLocaleDateString('es-MX')}\n` +
      (venta.cfdiComplemento?.[0]?.uuid ? `UUID: ${venta.cfdiComplemento[0].uuid}\n` : '') +
      `\nGracias por su compra.`;

    return this.sendMessage(venta.cliente.contactoTelefono, msg);
  }

  async enviarRecordatorioPago(cuentaId: number) {
    const cxc = await this.prisma.cuentaCobrar.findUnique({
      where: { id: cuentaId },
      include: { venta: { include: { cliente: true } } },
    });
    if (!cxc?.venta?.cliente?.contactoTelefono) throw new Error('Cliente sin telefono');

    const msg = `⚠️ *RECORDATORIO DE PAGO*\n\n` +
      `Cliente: ${cxc.venta.cliente.razonSocial}\n` +
      `Factura: ${cxc.venta.folio}\n` +
      `Saldo pendiente: $${Number(cxc.saldoPendiente).toFixed(2)}\n` +
      `Vencimiento: ${new Date(cxc.fechaVencimiento).toLocaleDateString('es-MX')}\n\n` +
      `Por favor realice su pago.`;

    return this.sendMessage(cxc.venta.cliente.contactoTelefono, msg);
  }

  async enviarCotizacion(cotizacionId: number) {
    const cot = await this.prisma.cotizacion.findUnique({
      where: { id: cotizacionId },
      include: { cliente: true, detalles: { include: { producto: true } } },
    });
    if (!cot?.cliente?.contactoTelefono) throw new Error('Cliente sin telefono');

    const items = cot.detalles.map((d) => `- ${d.cantidad}x ${d.producto?.descripcionCorta}: $${Number(d.total).toFixed(2)}`).join('\n');
    const msg = `📋 *COTIZACION*\n\n` +
      `Folio: ${cot.folio}\n` +
      `Cliente: ${cot.cliente.razonSocial}\n` +
      `Validez: ${cot.validezDias} dias\n\n` +
      `Productos:\n${items}\n\n` +
      `Total: $${Number(cot.total).toFixed(2)}`;

    return this.sendMessage(cot.cliente.contactoTelefono, msg);
  }

  async enviarEstadoCuenta(clienteId: number) {
    const cliente = await this.prisma.cliente.findUnique({ where: { id: clienteId } });
    if (!cliente?.contactoTelefono) throw new Error('Cliente sin telefono');

    const saldo = Number(cliente.saldoActual || 0);
    const vencido = Number(cliente.saldoVencido || 0);
    const disponible = Number(cliente.limiteCredito || 0) - saldo;

    const msg = `📊 *ESTADO DE CUENTA*\n\n` +
      `Cliente: ${cliente.razonSocial}\n` +
      `Saldo actual: $${saldo.toFixed(2)}\n` +
      `Vencido: $${vencido.toFixed(2)}\n` +
      `Credito disponible: $${disponible.toFixed(2)}`;

    return this.sendMessage(cliente.contactoTelefono, msg);
  }

  async enviarAlertaStock(productoId: number) {
    const prod = await this.prisma.producto.findUnique({ where: { id: productoId }, include: { inventario: { where: { almacenId: 1 } } } });
    if (!prod) throw new Error('Producto no encontrado');
    const stock = Number(prod.inventario[0]?.existenciaActual || 0);

    const msg = `⚠️ *ALERTA DE STOCK BAJO*\n\n` +
      `${prod.descripcionCorta}\n` +
      `Stock actual: ${stock} unidades\n` +
      `Codigo: ${prod.codigoInterno}\n\n` +
      `Se recomienda generar orden de compra.`;

    // Send to admin phone (hardcoded or from config)
    return this.sendMessage('5512345678', msg);
  }
}
