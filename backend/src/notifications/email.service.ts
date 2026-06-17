import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(private prisma: PrismaService) {}

  async sendInvoice(ventaId: number) {
    const venta = await this.prisma.venta.findUnique({
      where: { id: ventaId },
      include: {
        cliente: true,
        sucursal: true,
        detalles: { include: { producto: true } },
      },
    });

    if (!venta) throw new Error(`Venta ${ventaId} no encontrada`);

    const email = venta.cliente?.contactoEmail || '';
    const subject = `Factura ${venta.folio} — ERP Abarrotes`;
    const body = this.buildInvoiceBody(venta);

    this.logger.log(`[EMAIL PREVIEW] === ENVIAR FACTURA ===`);
    this.logger.log(`To: ${email || '(sin email configurado)'}`);
    this.logger.log(`Subject: ${subject}`);
    this.logger.log(`Body preview (first 500 chars): ${body.substring(0, 500)}`);

    return { sent: true, preview: { to: email, subject, body }, mode: 'DEV_LOG' };
  }

  async sendPaymentReminder(cuentaId: number) {
    const cuenta = await this.prisma.cuentaCobrar.findUnique({
      where: { id: cuentaId },
      include: {
        cliente: true,
        venta: true,
      },
    });

    if (!cuenta) throw new Error(`Cuenta por cobrar ${cuentaId} no encontrada`);

    const email = cuenta.cliente?.contactoEmail || '';
    const diasVencido = Math.ceil(
      (Date.now() - new Date(cuenta.fechaVencimiento).getTime()) / 86400000
    );
    const subject = `Recordatorio de pago — Venta ${cuenta.venta?.folio || cuentaId}`;
    const body = `
      <h2>Recordatorio de Pago</h2>
      <p>Estimado(a) <strong>${cuenta.cliente?.razonSocial || 'Cliente'}</strong>,</p>
      <p>Le recordamos que su cuenta presenta un saldo pendiente:</p>
      <ul>
        <li><strong>Venta:</strong> ${cuenta.venta?.folio || 'N/A'}</li>
        <li><strong>Saldo pendiente:</strong> $${Number(cuenta.saldoPendiente).toFixed(2)}</li>
        <li><strong>Vencimiento:</strong> ${new Date(cuenta.fechaVencimiento).toLocaleDateString('es-MX')}</li>
        <li><strong>Dias vencido:</strong> ${diasVencido > 0 ? diasVencido : 0}</li>
      </ul>
      <p>Favor de realizar el pago a la brevedad.</p>
    `;

    this.logger.log(`[EMAIL PREVIEW] === RECORDATORIO DE PAGO ===`);
    this.logger.log(`To: ${email || '(sin email configurado)'}`);
    this.logger.log(`Subject: ${subject}`);
    this.logger.log(`Saldo: $${Number(cuenta.saldoPendiente).toFixed(2)}, Dias vencido: ${diasVencido}`);

    return { sent: true, preview: { to: email, subject, body, saldo: Number(cuenta.saldoPendiente), diasVencido }, mode: 'DEV_LOG' };
  }

  async sendLowStockAlert(productoId: number) {
    const producto = await this.prisma.producto.findUnique({
      where: { id: productoId },
      include: {
        inventario: { include: { almacen: true } },
        categoria: true,
      },
    });

    if (!producto) throw new Error(`Producto ${productoId} no encontrado`);

    const inventarios = producto.inventario || [];
    const body = `
      <h2>Alerta de Bajo Inventario</h2>
      <p>El producto <strong>${producto.descripcionCorta}</strong> (${producto.codigoInterno}) tiene existencias bajas:</p>
      <table border="1" cellpadding="8" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:500px;">
        <tr><th>Almacen</th><th>Existencia</th><th>Minimo</th></tr>
        ${inventarios.map((inv) => `
          <tr>
            <td>${inv.almacen?.nombre || 'N/A'}</td>
            <td style="text-align:right">${Number(inv.existenciaActual).toFixed(2)}</td>
            <td style="text-align:right">${Number(inv.existenciaMinima).toFixed(2)}</td>
          </tr>
        `).join('')}
      </table>
      <p>Se requiere reorden para evitar desabasto.</p>
    `;

    this.logger.warn(`[EMAIL PREVIEW] === ALERTA BAJO STOCK ===`);
    this.logger.warn(`Producto: ${producto.descripcionCorta} (${producto.codigoInterno})`);
    inventarios.forEach((inv) => {
      this.logger.warn(`  Almacen ${inv.almacen?.nombre}: ${inv.existenciaActual} (min ${inv.existenciaMinima})`);
    });

    return { sent: true, preview: { producto: producto.descripcionCorta, body }, mode: 'DEV_LOG' };
  }

  private buildInvoiceBody(venta: any): string {
    const items = (venta.detalles || []).map(
      (d: any, idx: number) => `
        <tr>
          <td>${idx + 1}</td>
          <td>${d.producto?.descripcionCorta || '-'}</td>
          <td style="text-align:right">${Number(d.cantidad).toFixed(2)}</td>
          <td style="text-align:right">$${Number(d.precioUnitario).toFixed(2)}</td>
          <td style="text-align:right">$${Number(d.total).toFixed(2)}</td>
        </tr>
      `
    ).join('');

    return `
      <h2>Factura ${venta.folio}</h2>
      <p>Sucursal: ${venta.sucursal?.nombre || 'N/A'}</p>
      <p>Cliente: ${venta.cliente?.razonSocial || 'N/A'}</p>
      <p>Fecha: ${new Date(venta.createdAt).toLocaleDateString('es-MX')}</p>
      <table border="1" cellpadding="8" cellspacing="0" style="border-collapse:collapse;width:100%">
        <thead>
          <tr><th>#</th><th>Producto</th><th>Cant</th><th>P.Unit</th><th>Total</th></tr>
        </thead>
        <tbody>${items}</tbody>
      </table>
      <p style="font-size:18px;font-weight:bold;text-align:right;margin-top:16px">
        Total: $${Number(venta.total).toFixed(2)}
      </p>
    `;
  }
}
