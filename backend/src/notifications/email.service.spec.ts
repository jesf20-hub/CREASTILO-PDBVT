import { Test, TestingModule } from '@nestjs/testing';
import { EmailService } from './email.service';
import { PrismaService } from '../prisma/prisma.service';

const sendMailMock = jest.fn();
jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({ sendMail: sendMailMock })),
}));

describe('EmailService', () => {
  let service: EmailService;
  const mockPrisma = {
    venta: { findUnique: jest.fn() },
    cuentaCobrar: { findUnique: jest.fn() },
    producto: { findUnique: jest.fn() },
    configuracionGeneral: { findFirst: jest.fn() },
    emailConfiguracion: { findFirst: jest.fn(), updateMany: jest.fn(), create: jest.fn() },
    emailLog: { create: jest.fn(), findMany: jest.fn(), count: jest.fn() },
  };

  const originalEnv = { ...process.env };

  const ventaMock = {
    id: 1,
    folio: 'VT-000001',
    total: 199.5,
    createdAt: new Date('2026-08-01'),
    cliente: { razonSocial: 'Cliente Test', contactoEmail: 'cliente@test.com' },
    sucursal: { nombre: 'Matriz' },
    detalles: [{ producto: { descripcionCorta: 'Coca 2L' }, cantidad: 3, precioUnitario: 33.17, total: 99.5 }],
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;

    const module: TestingModule = await Test.createTestingModule({
      providers: [EmailService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();
    service = module.get<EmailService>(EmailService);

    // Sin config en BD por defecto — los tests existentes siguen probando la
    // ruta de fallback a variables de entorno (ver ADR-008).
    mockPrisma.emailConfiguracion.findFirst.mockResolvedValue(null);
    mockPrisma.emailLog.create.mockResolvedValue({});
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('sin SMTP configurado', () => {
    it('cae a modo DEV_LOG y no intenta enviar nada', async () => {
      mockPrisma.venta.findUnique.mockResolvedValue(ventaMock);

      const result = await service.sendInvoice(1);

      expect(result.mode).toBe('DEV_LOG');
      expect(result.sent).toBe(false);
      expect(sendMailMock).not.toHaveBeenCalled();
      expect(result.preview.to).toBe('cliente@test.com');
    });
  });

  describe('con SMTP configurado', () => {
    beforeEach(async () => {
      process.env.SMTP_HOST = 'smtp.test.com';
      process.env.SMTP_USER = 'user@test.com';
      process.env.SMTP_PASS = 'secret';

      // Recrear el servicio para que lea las nuevas env vars (getTransporter cachea)
      const module: TestingModule = await Test.createTestingModule({
        providers: [EmailService, { provide: PrismaService, useValue: mockPrisma }],
      }).compile();
      service = module.get<EmailService>(EmailService);
    });

    it('envía el correo real vía nodemailer', async () => {
      mockPrisma.venta.findUnique.mockResolvedValue(ventaMock);
      sendMailMock.mockResolvedValue({ messageId: 'abc' });

      const result = await service.sendInvoice(1);

      expect(result.mode).toBe('SMTP');
      expect(result.sent).toBe(true);
      expect(sendMailMock).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'cliente@test.com', subject: expect.stringContaining('VT-000001') }),
      );
    });

    it('reporta el error sin lanzar excepción si nodemailer falla', async () => {
      mockPrisma.venta.findUnique.mockResolvedValue(ventaMock);
      sendMailMock.mockRejectedValue(new Error('Conexión SMTP rechazada'));

      const result = await service.sendInvoice(1);

      expect(result.sent).toBe(false);
      expect(result.mode).toBe('SMTP');
      expect(result.error).toContain('Conexión SMTP rechazada');
    });
  });

  it('sendLowStockAlert usa ADMIN_EMAIL si está configurado, si no el email de la empresa', async () => {
    mockPrisma.producto.findUnique.mockResolvedValue({
      descripcionCorta: 'Coca 2L', codigoInterno: 'P001', inventario: [],
    });
    mockPrisma.configuracionGeneral.findFirst.mockResolvedValue({ empresaEmail: 'empresa@erp.com' });

    const result = await service.sendLowStockAlert(1);

    expect(result.preview.to).toBe('empresa@erp.com');
  });

  it('sendInvoice lanza error si la venta no existe', async () => {
    mockPrisma.venta.findUnique.mockResolvedValue(null);
    await expect(service.sendInvoice(999)).rejects.toThrow('Venta 999 no encontrada');
  });

  // Regresión: EmailPage.tsx (frontend) llamaba a history/config/test sin que
  // existieran — ver docs/vault/Decisiones/ADR-008-email-config-y-carta-porte.md
  describe('getConfig', () => {
    it('reporta origen NINGUNO si no hay config en BD ni en .env', async () => {
      const config = await service.getConfig();
      expect(config.origen).toBe('NINGUNO');
    });

    it('reporta origen ENV si solo hay variables de entorno', async () => {
      process.env.SMTP_HOST = 'smtp.env.com';
      process.env.SMTP_USER = 'env@test.com';
      const config = await service.getConfig();
      expect(config.origen).toBe('ENV');
      expect(config.host).toBe('smtp.env.com');
    });

    it('reporta origen BD y nunca expone la contraseña', async () => {
      mockPrisma.emailConfiguracion.findFirst.mockResolvedValue({
        id: 1, host: 'smtp.bd.com', port: 465, secure: true, user: 'bd@test.com', pass: 'no-deberia-salir', from: 'noreply@erp.com',
      });
      const config: any = await service.getConfig();
      expect(config.origen).toBe('BD');
      expect(config.host).toBe('smtp.bd.com');
      expect(config.pass).toBeUndefined();
    });
  });

  describe('updateConfig', () => {
    it('desactiva la config previa y crea una nueva', async () => {
      mockPrisma.emailConfiguracion.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.emailConfiguracion.create.mockResolvedValue({ id: 5 });

      const result = await service.updateConfig({ host: 'smtp.nuevo.com', user: 'u', pass: 'p' });

      expect(mockPrisma.emailConfiguracion.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { activo: true }, data: { activo: false } }),
      );
      expect(mockPrisma.emailConfiguracion.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ host: 'smtp.nuevo.com', activo: true }) }),
      );
      expect(result.id).toBe(5);
    });

    it('invalida el transporter cacheado tras actualizar', async () => {
      mockPrisma.emailConfiguracion.updateMany.mockResolvedValue({ count: 0 });
      mockPrisma.emailConfiguracion.create.mockResolvedValue({ id: 1 });
      mockPrisma.venta.findUnique.mockResolvedValue(ventaMock);

      // Fuerza a que se resuelva el transporter una vez (cachea "sin config")
      await service.sendInvoice(1);
      // Actualiza la config
      mockPrisma.emailConfiguracion.findFirst.mockResolvedValue({
        id: 9, host: 'smtp.bd.com', port: 587, secure: false, user: 'bd@test.com', pass: 'x',
      });
      await service.updateConfig({ host: 'smtp.bd.com', user: 'bd@test.com', pass: 'x' });
      sendMailMock.mockResolvedValue({ messageId: '1' });

      const result = await service.sendInvoice(1);

      // Si la caché no se hubiera invalidado, seguiría en DEV_LOG
      expect(result.mode).toBe('SMTP');
    });
  });

  describe('sendTest', () => {
    it('rechaza si no hay destinatario disponible', async () => {
      mockPrisma.configuracionGeneral.findFirst.mockResolvedValue(null);
      await expect(service.sendTest()).rejects.toThrow();
    });

    it('envía a un destinatario explícito', async () => {
      const result = await service.sendTest('destino@test.com');
      expect(result.to).toBe('destino@test.com');
      expect(result.mode).toBe('DEV_LOG'); // sin SMTP configurado en este test
    });
  });

  describe('getHistory', () => {
    it('devuelve la lista paginada', async () => {
      mockPrisma.emailLog.findMany.mockResolvedValue([{ id: 1, destinatario: 'a@b.com' }]);
      mockPrisma.emailLog.count.mockResolvedValue(1);

      const result = await service.getHistory({});

      expect(result.total).toBe(1);
      expect(result.data).toHaveLength(1);
    });
  });

  describe('registro en EmailLog', () => {
    it('registra cada envío, exitoso o no', async () => {
      mockPrisma.venta.findUnique.mockResolvedValue(ventaMock);
      await service.sendInvoice(1);
      expect(mockPrisma.emailLog.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ tipo: 'FACTURA', modo: 'DEV_LOG', exitoso: true }) }),
      );
    });
  });
});
