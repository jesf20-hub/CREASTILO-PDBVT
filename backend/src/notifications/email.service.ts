import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../prisma/prisma.service';

type DispatchResult = { sent: boolean; mode: 'SMTP' | 'DEV_LOG'; error?: string };

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: nodemailer.Transporter | null = null;
  private transporterChecked = false;

  constructor(private prisma: PrismaService) {}

  /**
   * Crea el transporter SMTP. Prioridad: configuración activa en BD
   * (EmailConfiguracion, editable desde la UI) → variables de entorno → null
   * (modo DEV_LOG, solo log, no falla). Ver docs/vault/Decisiones/ADR-008.
   */
  private async getTransporter(): Promise<nodemailer.Transporter | null> {
    if (this.transporterChecked) return this.transporter;
    this.transporterChecked = true;

    const dbConfig = await this.prisma.emailConfiguracion.findFirst({ where: { activo: true }, orderBy: { id: 'desc' } });
    if (dbConfig) {
      this.transporter = nodemailer.createTransport({
        host: dbConfig.host,
        port: dbConfig.port,
        secure: dbConfig.secure,
        auth: { user: dbConfig.user, pass: dbConfig.pass },
      });
      return this.transporter;
    }

    const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
    if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
      this.logger.warn('SMTP no configurado (ni en BD ni en .env) — los correos solo se registrarán en log (modo DEV_LOG)');
      return null;
    }

    this.transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
    return this.transporter;
  }

  /** Invalida el transporter cacheado — se llama tras actualizar la config desde la UI. */
  private resetTransporterCache() {
    this.transporter = null;
    this.transporterChecked = false;
  }

  private async getFrom(): Promise<string | undefined> {
    const dbConfig = await this.prisma.emailConfiguracion.findFirst({ where: { activo: true }, orderBy: { id: 'desc' } });
    return dbConfig?.from || dbConfig?.user || process.env.SMTP_FROM || process.env.SMTP_USER;
  }

  /** Envía el correo si hay SMTP configurado; si no, solo registra el preview en log. Siempre deja rastro en EmailLog. */
  private async dispatch(to: string, subject: string, html: string, tipo: string): Promise<DispatchResult> {
    const transporter = await this.getTransporter();

    if (!transporter || !to) {
      this.logger.log(`[EMAIL PREVIEW] To: ${to || '(sin email configurado)'} | Subject: ${subject}`);
      await this.logEmail(to, subject, tipo, 'DEV_LOG', true);
      return { sent: false, mode: 'DEV_LOG' };
    }

    try {
      await transporter.sendMail({
        from: await this.getFrom(),
        to,
        subject,
        html,
      });
      this.logger.log(`Email enviado a ${to}: ${subject}`);
      await this.logEmail(to, subject, tipo, 'SMTP', true);
      return { sent: true, mode: 'SMTP' };
    } catch (err: any) {
      this.logger.error(`Error enviando email a ${to}: ${err.message}`);
      await this.logEmail(to, subject, tipo, 'SMTP', false, err.message);
      return { sent: false, mode: 'SMTP', error: err.message };
    }
  }

  private async logEmail(destinatario: string, asunto: string, tipo: string, modo: string, exitoso: boolean, error?: string) {
    try {
      await this.prisma.emailLog.create({
        data: { destinatario: destinatario || '(sin destinatario)', asunto, tipo, modo, exitoso, error },
      });
    } catch (err: any) {
      // Un fallo al escribir el log nunca debe tumbar el envío que sí ocurrió.
      this.logger.error(`No se pudo registrar el email en el historial: ${err.message}`);
    }
  }

  // ==================== Config (editable desde UI) ====================

  /** Estado actual de la configuración — nunca devuelve la contraseña. */
  async getConfig() {
    const dbConfig = await this.prisma.emailConfiguracion.findFirst({ where: { activo: true }, orderBy: { id: 'desc' } });
    if (dbConfig) {
      return {
        origen: 'BD' as const,
        host: dbConfig.host,
        port: dbConfig.port,
        secure: dbConfig.secure,
        user: dbConfig.user,
        from: dbConfig.from,
      };
    }

    const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_SECURE, SMTP_FROM } = process.env;
    if (SMTP_HOST && SMTP_USER) {
      return {
        origen: 'ENV' as const,
        host: SMTP_HOST,
        port: Number(SMTP_PORT) || 587,
        secure: SMTP_SECURE === 'true',
        user: SMTP_USER,
        from: SMTP_FROM,
      };
    }

    return { origen: 'NINGUNO' as const, host: null, port: null, secure: false, user: null, from: null };
  }

  async updateConfig(data: { host: string; port?: number; secure?: boolean; user: string; pass: string; from?: string }) {
    // Singleton: desactiva cualquier config previa y crea la nueva — conserva
    // historial de configuraciones anteriores en vez de sobreescribir en sitio.
    await this.prisma.emailConfiguracion.updateMany({ where: { activo: true }, data: { activo: false } });
    const created = await this.prisma.emailConfiguracion.create({
      data: {
        host: data.host,
        port: data.port || 587,
        secure: data.secure ?? false,
        user: data.user,
        pass: data.pass,
        from: data.from,
        activo: true,
      },
    });
    this.resetTransporterCache();
    return { message: 'Configuración SMTP actualizada', id: created.id };
  }

  async sendTest(to?: string) {
    const config = await this.prisma.configuracionGeneral.findFirst();
    const destino = to || process.env.ADMIN_EMAIL || config?.empresaEmail || '';
    if (!destino) throw new NotFoundException('No hay destinatario de prueba: pasa "to" o configura ADMIN_EMAIL / el email de la empresa');

    const subject = 'Correo de prueba — ERP Abarrotes';
    const body = `<h2>Correo de prueba</h2><p>Si recibiste esto, la configuración SMTP funciona correctamente.</p><p>Enviado: ${new Date().toLocaleString('es-MX')}</p>`;
    const result = await this.dispatch(destino, subject, body, 'PRUEBA');
    return { ...result, to: destino };
  }

  async getHistory(query: { page?: number; limit?: number }) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const [data, total] = await Promise.all([
      this.prisma.emailLog.findMany({
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.emailLog.count(),
    ]);
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  // ==================== Envíos de negocio ====================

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

    const result = await this.dispatch(email, subject, body, 'FACTURA');

    return { ...result, preview: { to: email, subject, body } };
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

    const result = await this.dispatch(email, subject, body, 'RECORDATORIO');

    return { ...result, preview: { to: email, subject, body, saldo: Number(cuenta.saldoPendiente), diasVencido } };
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

    const config = await this.prisma.configuracionGeneral.findFirst();
    const to = process.env.ADMIN_EMAIL || config?.empresaEmail || '';
    const subject = `Alerta de bajo inventario — ${producto.descripcionCorta}`;

    const result = await this.dispatch(to, subject, body, 'BAJO_STOCK');

    return { ...result, preview: { to, producto: producto.descripcionCorta, body } };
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
