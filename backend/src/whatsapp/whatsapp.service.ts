import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as https from 'https';

@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name);

  constructor(private prisma: PrismaService) {}

  private async sendMessage(phone: string, message: string) {
    const waNumber = phone.replace(/\D/g, '');
    const url = `https://api.whatsapp.com/send?phone=52${waNumber}&text=${encodeURIComponent(message)}`;

    this.logger.log(`WhatsApp link generado: ${waNumber}`);

    return {
      success: true,
      waLink: url,
      phone: waNumber,
      message: 'Envio simulado. En produccion conecta con Twilio/WhatsApp Business API.',
    };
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
