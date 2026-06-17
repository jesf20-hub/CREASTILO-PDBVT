import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class OcrService {
  private readonly logger = new Logger(OcrService.name);

  constructor(private prisma: PrismaService) {}

  async procesarFactura(file: any, userId: number) {
    if (!file) throw new BadRequestException('Archivo requerido (XML o PDF)');

    let xmlContent = '';
    if (file.mimetype === 'text/xml' || file.mimetype === 'application/xml' || file.originalname?.endsWith('.xml')) {
      xmlContent = file.buffer.toString('utf-8');
    } else if (file.originalname?.endsWith('.pdf')) {
      this.logger.warn('PDF detectado - OCR basico. Para mejor soporte instalar pdf-parse.');
      xmlContent = file.buffer.toString('utf-8').substring(0, 2000);
    } else {
      throw new BadRequestException('Solo archivos XML (CFDI) o PDF soportados');
    }

    const extracted = this.extractFromXml(xmlContent);

    if (extracted.rfcEmisor && extracted.total) {
      let proveedor = await this.prisma.proveedor.findFirst({ where: { rfc: extracted.rfcEmisor } });

      if (!proveedor) {
        proveedor = await this.prisma.proveedor.create({
          data: {
            codigo: extracted.rfcEmisor,
            rfc: extracted.rfcEmisor,
            razonSocial: extracted.razonSocialEmisor || 'PROVEEDOR IMPORTADO',
            diasCredito: 0, limiteCredito: 100000,
          },
        });
        this.logger.log(`Proveedor creado: ${proveedor.razonSocial}`);
      }

      const factura = await this.prisma.facturaProveedor.create({
        data: {
          folio: extracted.folio || `OCR-${Date.now()}`,
          proveedorId: proveedor.id,
          uuidCfdi: extracted.uuid,
          serie: extracted.serie,
          folioFiscal: extracted.folio,
          fechaFactura: extracted.fecha ? new Date(extracted.fecha) : new Date(),
          subtotal: extracted.subtotal,
          iva: extracted.iva,
          total: extracted.total,
          xmlCfdi: xmlContent,
        },
      });

      await this.prisma.cuentaPagar.create({
        data: {
          facturaProveedorId: factura.id,
          proveedorId: proveedor.id,
          fechaFactura: factura.fechaFactura,
          fechaVencimiento: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          montoOriginal: extracted.total,
          saldoPendiente: extracted.total,
          diasCredito: 30,
        },
      });

      return {
        proveedor: proveedor.razonSocial,
        rfc: extracted.rfcEmisor,
        folio: extracted.folio,
        uuid: extracted.uuid,
        total: extracted.total,
        mensaje: 'Factura procesada y CxP creada automaticamente',
      };
    }

    return {
      mensaje: 'No se pudo extraer datos del archivo',
      xmlPreview: xmlContent.substring(0, 500),
    };
  }

  private extractFromXml(xml: string) {
    const tag = (name: string) => {
      const m = xml.match(new RegExp(`<[^>]*${name}[^>]*>([^<]+)`));
      return m ? m[1].trim() : '';
    };

    const emisorRfc = tag('Emisor')?.match(/Rfc="([^"]+)"/)?.[1] || '';
    const emisorNombre = tag('Emisor')?.match(/Nombre="([^"]+)"/)?.[1] || '';
    const receptorRfc = tag('Receptor')?.match(/Rfc="([^"]+)"/)?.[1] || '';
    const folio = tag('Comprobante')?.match(/Folio="([^"]+)"/)?.[1] || '';
    const serie = tag('Comprobante')?.match(/Serie="([^"]+)"/)?.[1] || '';
    const fecha = tag('Comprobante')?.match(/Fecha="([^"]+)"/)?.[1] || '';
    const subtotal = parseFloat(tag('Comprobante')?.match(/SubTotal="([^"]+)"/)?.[1] || '0');
    const total = parseFloat(tag('Comprobante')?.match(/Total="([^"]+)"/)?.[1] || '0');
    const iva = total - subtotal;

    const timbre = xml.match(/<tfd:TimbreFiscalDigital[^>]+UUID="([^"]+)"/);
    const uuid = timbre ? timbre[1] : '';

    return { rfcEmisor: emisorRfc, razonSocialEmisor: emisorNombre, rfcReceptor: receptorRfc, folio, serie, fecha, subtotal, iva: Math.max(0, iva), total, uuid };
  }
}
