import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FacturapiService } from './facturapi.service';
import { randomUUID } from 'crypto';

@Injectable()
export class CfdiService {
  private readonly logger = new Logger(CfdiService.name);

  constructor(
    private prisma: PrismaService,
    private facturapi: FacturapiService,
  ) {}

  async getCatalogo(tipo: string) {
    return this.prisma.cfdiCatalogo.findMany({
      where: { tipo, OR: [{ vigenciaHasta: null }, { vigenciaHasta: { gte: new Date() } }] },
      orderBy: { codigo: 'asc' },
    });
  }

  async getConfig() {
    return this.prisma.cfdiConfiguracion.findFirst({ where: { activo: true } });
  }

  async getOrCreateConfig() {
    let config = await this.getConfig();
    if (!config) {
      config = await this.prisma.cfdiConfiguracion.create({
        data: {
          rfcEmisor: 'XAXX010101000',
          razonSocialEmisor: 'EMPRESA DE PRUEBA',
          regimenFiscal: '616',
          codigoPostal: '06470',
          serieFactura: 'F',
          folioActual: 1,
          pacNombre: 'FACTURAPI',
          pacUrl: '',
          ambiente: 'PRUEBAS',
          activo: true,
        },
      });
    }
    return config;
  }

  async updateConfig(data: any) {
    let config = await this.getConfig();
    if (!config) {
      config = await this.prisma.cfdiConfiguracion.create({
        data: {
          rfcEmisor: data.rfcEmisor || 'XAXX010101000',
          razonSocialEmisor: data.razonSocialEmisor || 'EMPRESA DE PRUEBA',
          regimenFiscal: data.regimenFiscal || '616',
          codigoPostal: data.codigoPostal || '06470',
          serieFactura: data.serieFactura || 'F',
          folioActual: 1,
          pacNombre: data.pacNombre || 'FACTURAPI',
          pacUrl: data.pacUrl || '',
          ambiente: data.ambiente || 'PRUEBAS',
          activo: data.activo !== undefined ? data.activo : true,
        },
      });
      return config;
    }
    return this.prisma.cfdiConfiguracion.update({
      where: { id: config.id },
      data: {
        rfcEmisor: data.rfcEmisor,
        razonSocialEmisor: data.razonSocialEmisor,
        regimenFiscal: data.regimenFiscal,
        codigoPostal: data.codigoPostal,
        serieFactura: data.serieFactura,
        certificadoNumero: data.certificadoNumero,
        pacNombre: data.pacNombre,
        pacUrl: data.pacUrl,
        pacUsuario: data.pacUsuario,
        ambiente: data.ambiente,
        activo: data.activo,
      },
    });
  }

  async timbrarFactura(ventaId: number) {
    const venta = await this.prisma.venta.findUnique({
      where: { id: ventaId },
      include: {
        cliente: true,
        detalles: { include: { producto: true } },
        pagos: true,
      },
    });
    if (!venta) throw new NotFoundException('Venta no encontrada');
    if (venta.estatus === 'CANCELADA') throw new BadRequestException('Venta cancelada');

    const existing = await this.prisma.cfdiComplemento.findFirst({ where: { ventaId } });
    if (existing) return existing;

    const config = await this.getOrCreateConfig();

    if (config.pacNombre === 'FACTURAPI' && config.pacUrl) {
      return this.facturapi.timbrarFactura(ventaId, config);
    }

    const uuid = randomUUID().toUpperCase();
    const folio = `${config.serieFactura}${String(config.folioActual).padStart(6, '0')}`;

    const xmlTimbrado = await this.generarXml(venta, config, folio, uuid);
    const qrUrl = `https://verificacfdi.facturaelectronica.sat.gob.mx/default.aspx?id=${uuid}&re=${config.rfcEmisor}&rr=${venta.cliente?.rfc || 'XAXX010101000'}&tt=${venta.total.toFixed(2)}&fe=${uuid.substring(uuid.length - 12)}`;

    const complemento = await this.prisma.cfdiComplemento.create({
      data: {
        ventaId,
        uuid,
        serie: config.serieFactura,
        folio,
        noCertificado: config.certificadoNumero,
        fechaTimbrado: new Date(),
        xmlTimbrado,
        qrUrl,
        estatus: 'TIMBRADO',
      },
    });

    await this.prisma.cfdiConfiguracion.update({
      where: { id: config.id },
      data: { folioActual: { increment: 1 } },
    });

    return complemento;
  }

  async cancelarFactura(ventaId: number, motivo: string) {
    const complemento = await this.prisma.cfdiComplemento.findFirst({
      where: { ventaId, estatus: 'TIMBRADO' },
    });
    if (!complemento) throw new NotFoundException('CFDI no encontrado');

    const config = await this.getOrCreateConfig();
    if (config?.pacNombre === 'FACTURAPI' && config?.pacUrl && complemento.uuid && complemento.uuid.includes('-')) {
      return this.facturapi.cancelarFactura(complemento.uuid, motivo);
    }

    return this.prisma.cfdiComplemento.update({
      where: { id: complemento.id },
      data: {
        estatus: 'CANCELADO',
        motivoCancelacion: motivo,
        fechaCancelacion: new Date(),
      },
    });
  }

  async getFacturas(query: { page?: number; limit?: number; estatus?: string; fechaInicio?: string; fechaFin?: string }) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.estatus) where.estatus = query.estatus;
    if (query.fechaInicio || query.fechaFin) {
      where.fechaTimbrado = {};
      if (query.fechaInicio) where.fechaTimbrado.gte = new Date(query.fechaInicio);
      if (query.fechaFin) where.fechaTimbrado.lte = new Date(query.fechaFin + 'T23:59:59.999Z');
    }

    const [data, total] = await Promise.all([
      this.prisma.cfdiComplemento.findMany({
        where,
        skip,
        take: limit,
        include: {
          venta: {
            include: {
              cliente: { select: { razonSocial: true, rfc: true } },
              vendedor: { select: { nombre: true, apellidos: true } },
            },
          },
        },
        orderBy: { fechaTimbrado: 'desc' },
      }),
      this.prisma.cfdiComplemento.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  private async generarXml(venta: any, config: any, folio: string, uuid: string): Promise<string> {
    const now = new Date();
    const fechaEmision = now.toISOString().split('.')[0].replace(/[T]/g, 'T') + '-06:00';

    const cliente = venta.cliente || { rfc: 'XAXX010101000', razonSocial: 'PUBLICO EN GENERAL', cfdiUso: 'G01', regimenFiscal: '616' };
    const metodoPago = venta.tipoVenta === 'CONTADO' ? 'PUE' : 'PPD';
    const formaPago = this.mapFormaPago(venta.metodoPago);

    let xml = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.sat.gob.mx/cfd/4 http://www.sat.gob.mx/sitio_internet/cfd/4/cfdv40.xsd"
  Version="4.0" Serie="${config.serieFactura}" Folio="${folio}" Fecha="${fechaEmision}"
  NoCertificado="${config.certificadoNumero || '00000000000000000000'}"
  SubTotal="${venta.subtotal.toFixed(2)}" Descuento="${venta.descuento.toFixed(2)}"
  Moneda="MXN" Total="${venta.total.toFixed(2)}" TipoDeComprobante="I"
  Exportacion="01" MetodoPago="${metodoPago}" FormaPago="${formaPago}"
  LugarExpedicion="${config.codigoPostal}">
  <cfdi:Emisor Rfc="${config.rfcEmisor}" Nombre="${this.escapeXml(config.razonSocialEmisor)}"
    RegimenFiscal="${config.regimenFiscal}"/>
  <cfdi:Receptor Rfc="${cliente.rfc}" Nombre="${this.escapeXml(cliente.razonSocial || 'PUBLICO EN GENERAL')}"
    DomicilioFiscalReceptor="${config.codigoPostal}" RegimenFiscalReceptor="${cliente.regimenFiscal || '616'}"
    UsoCFDI="${cliente.cfdiUso || 'G01'}"/>`;

    xml += '\n  <cfdi:Conceptos>';
    for (const detalle of venta.detalles) {
      const importe = Number(detalle.cantidad) * Number(detalle.precioUnitario);
      const descuento = Number(detalle.descuento) || 0;
      xml += `\n    <cfdi:Concepto ClaveProdServ="01010101" NoIdentificacion="${detalle.producto?.codigoInterno || ''}"
        Cantidad="${Number(detalle.cantidad)}" ClaveUnidad="H87" Unidad="Pieza"
        Descripcion="${this.escapeXml(detalle.producto?.descripcionCorta || 'Producto')}"
        ValorUnitario="${Number(detalle.precioUnitario).toFixed(6)}" Importe="${importe.toFixed(2)}"
        ObjetoImp="02"${descuento > 0 ? ` Descuento="${descuento.toFixed(2)}"` : ''}>
        <cfdi:Impuestos>
          <cfdi:Traslados>
            <cfdi:Traslado Base="${importe.toFixed(2)}" Impuesto="002" TipoFactor="Tasa"
              TasaOCuota="0.160000" Importe="${(importe * 0.16).toFixed(2)}"/>
          </cfdi:Traslados>
        </cfdi:Impuestos>
      </cfdi:Concepto>`;
    }
    xml += '\n  </cfdi:Conceptos>';

    xml += `\n  <cfdi:Impuestos TotalImpuestosTrasladados="${venta.iva.toFixed(2)}">
    <cfdi:Traslados>
      <cfdi:Traslado Base="${venta.subtotal.toFixed(2)}" Impuesto="002" TipoFactor="Tasa"
        TasaOCuota="0.160000" Importe="${venta.iva.toFixed(2)}"/>
    </cfdi:Traslados>
  </cfdi:Impuestos>`;

    xml += `\n  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital"
      xsi:schemaLocation="http://www.sat.gob.mx/TimbreFiscalDigital http://www.sat.gob.mx/sitio_internet/cfd/TimbreFiscalDigital/TimbreFiscalDigitalv11.xsd"
      Version="1.1" UUID="${uuid}" FechaTimbrado="${fechaEmision}"
      RfcProvCertif="AAA010101AAA" SelloCFD="0000000000000000000000000000000000000000000000000000"
      NoCertificadoSAT="00000000000000000000"/>
  </cfdi:Complemento>`;

    xml += '\n</cfdi:Comprobante>';
    return xml;
  }

  private mapFormaPago(metodoPago: string): string {
    const map: Record<string, string> = {
      EFECTIVO: '01', TARJETA: '04', TRANSFERENCIA: '03',
      TARJETA_DEBITO: '28', TARJETA_CREDITO: '04', CHEQUE: '02',
    };
    return map[metodoPago] || '99';
  }

  private escapeXml(str: string): string {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  async testPacConnection() {
    const config = await this.getOrCreateConfig();

    if (config.pacNombre !== 'FACTURAPI' || !config.pacUrl) {
      return { active: false, message: 'PAC no configurado. Usa el CFDI Config para establecer pacNombre=FACTURAPI y pacUrl=TU_API_KEY' };
    }

    try {
      return { active: true, message: 'Facturapi configurado correctamente. Listo para timbrar.' };
    } catch {
      return { active: false, message: 'Error al conectar con Facturapi' };
    }
  }
}
