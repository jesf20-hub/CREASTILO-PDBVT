import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse');

interface ExtractedInvoice {
  rfcEmisor: string;
  razonSocialEmisor: string;
  rfcReceptor: string;
  folio: string;
  serie: string;
  fecha: string;
  subtotal: number;
  iva: number;
  total: number;
  uuid: string;
}

@Injectable()
export class OcrService {
  private readonly logger = new Logger(OcrService.name);

  constructor(private prisma: PrismaService) {}

  async procesarFactura(file: any, userId: number) {
    if (!file) throw new BadRequestException('Archivo requerido (XML o PDF)');

    // La factura OCR no trae sucursal propia — se atribuye a la del usuario que la
    // sube, mismo criterio usado en el resto de creaciones de este proyecto donde
    // no hay una sucursal explícita en el flujo. Ver ADR-007.
    const usuario = await this.prisma.usuario.findUnique({ where: { id: userId }, select: { sucursalId: true } });

    let rawContent: string;
    let extracted: ExtractedInvoice;

    if (file.mimetype === 'text/xml' || file.mimetype === 'application/xml' || file.originalname?.endsWith('.xml')) {
      rawContent = file.buffer.toString('utf-8');
      extracted = this.extractFromXml(rawContent);
    } else if (file.mimetype === 'application/pdf' || file.originalname?.endsWith('.pdf')) {
      try {
        const parsed = await pdfParse(file.buffer);
        rawContent = parsed.text || '';
      } catch (err: any) {
        this.logger.error(`Error leyendo PDF: ${err.message}`);
        throw new BadRequestException('No se pudo leer el PDF. Verifica que no esté dañado o protegido.');
      }
      extracted = this.extractFromPdfText(rawContent);
    } else {
      throw new BadRequestException('Solo archivos XML (CFDI) o PDF soportados');
    }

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
          xmlCfdi: rawContent,
        },
      });

      await this.prisma.cuentaPagar.create({
        data: {
          facturaProveedorId: factura.id,
          proveedorId: proveedor.id,
          sucursalId: usuario?.sucursalId,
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
      mensaje: 'No se pudo extraer datos suficientes del archivo (se requiere al menos RFC del emisor y total). Revisa el documento o captúralo manualmente.',
      preview: rawContent.substring(0, 500),
    };
  }

  /** Extrae datos de un CFDI en XML leyendo los atributos reales de cada elemento. */
  private extractFromXml(xml: string): ExtractedInvoice {
    // Captura el contenido de atributos de un elemento (soporta namespace, self-closing y no self-closing).
    const tagAttrs = (name: string) => {
      const m = xml.match(new RegExp(`<[^:>\\s]*:?${name}\\b([^>]*)>`));
      return m ? m[1] : '';
    };
    const attr = (attrs: string, name: string) => attrs.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] || '';

    const comprobante = tagAttrs('Comprobante');
    const emisor = tagAttrs('Emisor');
    const receptor = tagAttrs('Receptor');

    const subtotal = parseFloat(attr(comprobante, 'SubTotal') || '0');
    const total = parseFloat(attr(comprobante, 'Total') || '0');

    const timbre = xml.match(/<[^:>\s]*:?TimbreFiscalDigital\b[^>]*\bUUID="([^"]+)"/);

    return {
      rfcEmisor: attr(emisor, 'Rfc'),
      razonSocialEmisor: attr(emisor, 'Nombre'),
      rfcReceptor: attr(receptor, 'Rfc'),
      folio: attr(comprobante, 'Folio'),
      serie: attr(comprobante, 'Serie'),
      fecha: attr(comprobante, 'Fecha'),
      subtotal,
      iva: Math.max(0, total - subtotal),
      total,
      uuid: timbre ? timbre[1] : '',
    };
  }

  /**
   * Extrae datos de un PDF de factura a partir del texto plano obtenido con pdf-parse.
   * Al no haber estructura de tags, se usan patrones de texto comunes en facturas mexicanas.
   * Es heurístico: la fiabilidad depende del formato del PDF de cada proveedor.
   */
  private extractFromPdfText(text: string): ExtractedInvoice {
    const clean = text.replace(/\s+/g, ' ');

    // RFC mexicano: 3-4 letras + 6 dígitos (fecha) + 3 alfanuméricos (homoclave)
    const rfcMatches = [...clean.matchAll(/\b([A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3})\b/g)].map((m) => m[1]);
    const rfcEmisor = rfcMatches[0] || '';

    const uuid = clean.match(/\b([0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12})\b/)?.[1] || '';
    const folio = clean.match(/folio\s*:?\s*([A-Za-z0-9-]+)/i)?.[1] || '';
    const serie = clean.match(/serie\s*:?\s*([A-Za-z0-9-]+)/i)?.[1] || '';
    const fechaMatch = clean.match(/fecha\s*:?\s*(\d{4}-\d{2}-\d{2})/i);
    const totalMatch = clean.match(/total\s*:?\s*\$?\s*([\d,]+\.\d{2})/i);
    const subtotalMatch = clean.match(/sub\s*total\s*:?\s*\$?\s*([\d,]+\.\d{2})/i);
    const razonMatch = clean.match(/(?:raz[oó]n social|emisor)\s*:?\s*([A-ZÑ0-9 .,]{5,80})/i);

    const total = parseFloat((totalMatch?.[1] || '0').replace(/,/g, ''));
    const subtotal = parseFloat((subtotalMatch?.[1] || '0').replace(/,/g, ''));

    if (!totalMatch) {
      this.logger.warn('OCR de PDF: no se pudo identificar el total con los patrones conocidos — revisar manualmente.');
    }

    return {
      rfcEmisor,
      razonSocialEmisor: razonMatch?.[1]?.trim() || '',
      rfcReceptor: rfcMatches[1] || '',
      folio,
      serie,
      fecha: fechaMatch?.[1] || '',
      subtotal,
      iva: Math.max(0, total - subtotal),
      total,
      uuid,
    };
  }
}
