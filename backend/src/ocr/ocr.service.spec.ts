import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { OcrService } from './ocr.service';
import { PrismaService } from '../prisma/prisma.service';

// Regresión: el extractor de XML CFDI tenía un bug donde el regex solo
// capturaba el texto DESPUÉS del tag (normalmente vacío/whitespace en un
// tag self-closing), nunca sus atributos — por lo que RFC/Folio/Total
// siempre salían vacíos. Ver docs/vault/Decisiones/ADR-001-integraciones-reales.md
const CFDI_XML = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0"
  Folio="123" Serie="A" Fecha="2026-08-01T10:00:00" SubTotal="100.00" Total="116.00">
  <cfdi:Emisor Rfc="AAA010101AAA" Nombre="Proveedor Test SA de CV" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="XAXX010101000"/>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" UUID="1234ABCD-5678-EFGH-9012-IJKLMNOPQRST"/>
  </cfdi:Complemento>
</cfdi:Comprobante>`;

function makeFile(overrides: Partial<any> = {}) {
  return {
    buffer: Buffer.from(CFDI_XML, 'utf-8'),
    mimetype: 'text/xml',
    originalname: 'factura.xml',
    ...overrides,
  };
}

describe('OcrService', () => {
  let service: OcrService;
  const mockPrisma = {
    proveedor: { findFirst: jest.fn(), create: jest.fn() },
    facturaProveedor: { create: jest.fn() },
    cuentaPagar: { create: jest.fn() },
    usuario: { findUnique: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [OcrService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();
    service = module.get<OcrService>(OcrService);
    mockPrisma.usuario.findUnique.mockResolvedValue({ sucursalId: 1 });
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('lanza BadRequestException si no se envía archivo', async () => {
    await expect(service.procesarFactura(null, 1)).rejects.toThrow(BadRequestException);
  });

  it('rechaza formatos distintos de XML/PDF', async () => {
    const file = makeFile({ mimetype: 'image/png', originalname: 'factura.png' });
    await expect(service.procesarFactura(file, 1)).rejects.toThrow('Solo archivos XML (CFDI) o PDF soportados');
  });

  describe('extracción de XML CFDI (regresión del bug de regex)', () => {
    it('extrae correctamente RFC, folio, total y UUID de un CFDI válido', async () => {
      mockPrisma.proveedor.findFirst.mockResolvedValue(null);
      mockPrisma.proveedor.create.mockResolvedValue({ id: 10, razonSocial: 'Proveedor Test SA de CV' });
      mockPrisma.facturaProveedor.create.mockResolvedValue({ id: 20 });
      mockPrisma.cuentaPagar.create.mockResolvedValue({ id: 30 });

      const result = await service.procesarFactura(makeFile(), 1);

      // Antes del fix, estos campos llegaban vacíos y procesarFactura devolvía
      // "No se pudo extraer datos" en vez de crear proveedor/factura/CxP.
      expect(result.rfc).toBe('AAA010101AAA');
      expect(result.folio).toBe('123');
      expect(result.total).toBe(116);
      expect(result.uuid).toBe('1234ABCD-5678-EFGH-9012-IJKLMNOPQRST');
      expect(result.mensaje).toContain('procesada');

      expect(mockPrisma.proveedor.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ rfc: 'AAA010101AAA', razonSocial: 'Proveedor Test SA de CV' }),
        }),
      );
      expect(mockPrisma.facturaProveedor.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ folio: '123', subtotal: 100, iva: 16, total: 116 }),
        }),
      );
      expect(mockPrisma.cuentaPagar.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ montoOriginal: 116, saldoPendiente: 116 }) }),
      );
    });

    it('reutiliza el proveedor existente si el RFC ya está registrado', async () => {
      mockPrisma.proveedor.findFirst.mockResolvedValue({ id: 5, razonSocial: 'Proveedor Existente' });
      mockPrisma.facturaProveedor.create.mockResolvedValue({ id: 20 });
      mockPrisma.cuentaPagar.create.mockResolvedValue({ id: 30 });

      const result = await service.procesarFactura(makeFile(), 1);

      expect(mockPrisma.proveedor.create).not.toHaveBeenCalled();
      expect(result.proveedor).toBe('Proveedor Existente');
    });

    it('no crea nada y devuelve mensaje de fallo si el XML no tiene los datos mínimos', async () => {
      const xmlVacio = '<cfdi:Comprobante></cfdi:Comprobante>';
      const result = await service.procesarFactura(makeFile({ buffer: Buffer.from(xmlVacio) }), 1);

      expect(result.mensaje).toContain('No se pudo extraer datos suficientes');
      expect(mockPrisma.facturaProveedor.create).not.toHaveBeenCalled();
    });
  });
});
