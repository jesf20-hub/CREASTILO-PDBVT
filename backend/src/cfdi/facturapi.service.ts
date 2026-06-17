import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as https from 'https';

interface FacturapiInvoiceItem {
  quantity: number;
  product: { description: string; product_key: string; price: number; unit_key?: string; unit_name?: string };
  discount?: number;
}

interface FacturapiInvoiceRequest {
  customer: {
    legal_name: string;
    tax_id: string;
    email?: string;
    tax_system?: string;
    address?: { zip: string };
  };
  items: FacturapiInvoiceItem[];
  payment_form: string;
  payment_method?: string;
  use: string;
  series?: string;
  currency?: string;
}

@Injectable()
export class FacturapiService {
  private readonly logger = new Logger(FacturapiService.name);
  private readonly baseUrl = 'www.facturapi.io';
  private apiKey: string | null = null;

  constructor(private prisma: PrismaService) {}

  private async getApiKey(): Promise<string> {
    if (this.apiKey) return this.apiKey;
    const config = await this.prisma.cfdiConfiguracion.findFirst({ where: { activo: true } });
    if (!config || !config.pacUrl) throw new BadRequestException('Configuracion CFDI incompleta. Configura la API Key de Facturapi.');
    this.apiKey = config.pacUrl;
    return this.apiKey!;
  }

  private async facturapiRequest(method: string, path: string, body?: any): Promise<any> {
    const apiKey = await this.getApiKey();

    return new Promise((resolve, reject) => {
      const data = body ? JSON.stringify(body) : undefined;
      const options: https.RequestOptions = {
        hostname: this.baseUrl,
        path: `/v2${path}`,
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'User-Agent': 'ERP-Abarrotes/1.0',
        },
      };

      const req = https.request(options, (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            if (res.statusCode && res.statusCode >= 400) {
              reject(new BadRequestException(parsed.message || `Facturapi error ${res.statusCode}`));
            } else {
              resolve(parsed);
            }
          } catch {
            reject(new BadRequestException(`Facturapi response error: ${body}`));
          }
        });
      });

      req.on('error', (err) => reject(new BadRequestException(`Facturapi connection error: ${err.message}`)));

      if (data) req.write(data);
      req.end();
    });
  }

  async timbrarFactura(ventaId: number, config: any) {
    const venta = await this.prisma.venta.findUnique({
      where: { id: ventaId },
      include: {
        cliente: true,
        detalles: { include: { producto: true } },
        pagos: true,
        sucursal: true,
      },
    });
    if (!venta) throw new BadRequestException('Venta no encontrada');

    const cliente = venta.cliente || { rfc: 'XAXX010101000', razonSocial: 'PUBLICO EN GENERAL', cfdiUso: 'G01', regimenFiscal: '616' };

    const items: FacturapiInvoiceItem[] = venta.detalles.map((d) => ({
      quantity: Number(d.cantidad),
      product: {
        description: d.producto?.descripcionCorta || 'Producto',
        product_key: '01010101',
        price: Number(d.precioUnitario),
        unit_key: 'H87',
        unit_name: 'Pieza',
      },
      discount: Number(d.descuento) || 0,
    }));

    const invoiceData: FacturapiInvoiceRequest = {
      customer: {
        legal_name: cliente.razonSocial || 'PUBLICO EN GENERAL',
        tax_id: cliente.rfc || 'XAXX010101000',
        tax_system: cliente.regimenFiscal || '616',
        address: { zip: config.codigoPostal || '06470' },
      },
      items,
      payment_form: this.mapFacturapiPaymentForm(venta.pagos?.[0]?.metodoPago || 'EFECTIVO'),
      payment_method: venta.tipoVenta === 'CREDITO' ? 'PPD' : 'PUE',
      use: cliente.cfdiUso || 'G01',
      series: config.serieFactura || 'F',
      currency: 'MXN',
    };

    if (venta.pagos?.[0]?.referencia) {
      (invoiceData as any).payment_form = venta.pagos[0].referencia;
    }

    try {
      const result = await this.facturapiRequest('POST', '/invoices', invoiceData);

      const complemento = await this.prisma.cfdiComplemento.create({
        data: {
          ventaId,
          uuid: result.uuid,
          serie: result.series || config.serieFactura,
          folio: result.numbering_range || '',
          noCertificado: result.certificate_number || '',
          fechaTimbrado: new Date(),
          xmlTimbrado: result.xml || '',
          cadenaOriginal: result.cadena_original || '',
          selloCfdi: result.stamp?.cfdi_seal || '',
          selloSat: result.stamp?.sat_seal || '',
          estatus: result.status === 'active' ? 'TIMBRADO' : 'PENDIENTE',
        },
      });

      await this.prisma.cfdiConfiguracion.update({
        where: { id: config.id },
        data: { folioActual: { increment: 1 } },
      });

      this.logger.log(`CFDI timbrado: UUID=${result.uuid}, Venta=${ventaId}`);
      return complemento;
    } catch (err: any) {
      this.logger.error(`Error timbrando CFDI: ${err.message}`);
      throw err;
    }
  }

  async cancelarFactura(uuid: string, motivo: string) {
    const cancelBody = { motive: motivo || '02' };

    try {
      const result = await this.facturapiRequest('DELETE', `/invoices/${uuid}`, cancelBody);

      await this.prisma.cfdiComplemento.updateMany({
        where: { uuid },
        data: {
          estatus: 'CANCELADO',
          motivoCancelacion: motivo,
          fechaCancelacion: new Date(),
        },
      });

      this.logger.log(`CFDI cancelado: UUID=${uuid}`);
      return result;
    } catch (err: any) {
      this.logger.error(`Error cancelando CFDI: ${err.message}`);
      throw err;
    }
  }

  async getFactura(uuid: string) {
    return this.facturapiRequest('GET', `/invoices/${uuid}`);
  }

  private mapFacturapiPaymentForm(metodo: string): string {
    const map: Record<string, string> = {
      EFECTIVO: '01', TARJETA_DEBITO: '28', TARJETA_CREDITO: '04',
      TRANSFERENCIA: '03', CHEQUE: '02', TARJETA: '04',
    };
    return map[metodo] || '01';
  }
}
