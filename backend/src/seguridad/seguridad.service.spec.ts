import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { authenticator } from 'otplib';
import { SeguridadService } from './seguridad.service';
import { PrismaService } from '../prisma/prisma.service';

// Regresión: la implementación anterior generaba el secreto en hex y lo metía en una
// URL otpauth:// que por estándar espera base32 — Google Authenticator/Authy nunca
// podían leerlo. Ver docs/vault/Decisiones para el detalle.
describe('SeguridadService — 2FA', () => {
  let service: SeguridadService;
  const mockPrisma = {
    usuario: { findUnique: jest.fn(), update: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [SeguridadService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();
    service = module.get<SeguridadService>(SeguridadService);
  });

  describe('enable2FA', () => {
    it('genera un secreto base32 válido y una URL otpauth:// que otplib puede leer', async () => {
      mockPrisma.usuario.findUnique.mockResolvedValue({ id: 1, username: 'admin' });
      mockPrisma.usuario.update.mockResolvedValue({});

      const { secret, qrUrl } = await service.enable2FA(1);

      expect(secret).toMatch(/^[A-Z2-7]+$/); // alfabeto base32 estándar
      expect(qrUrl).toContain('otpauth://totp/');
      expect(qrUrl).toContain(`secret=${secret}`);
      // Un código generado con el secreto debe validar correctamente contra sí mismo
      const token = authenticator.generate(secret);
      expect(authenticator.check(token, secret)).toBe(true);
    });

    it('deja 2FA en estado pendiente (no activado) hasta confirmar con verify2FA', async () => {
      mockPrisma.usuario.findUnique.mockResolvedValue({ id: 1, username: 'admin' });
      mockPrisma.usuario.update.mockResolvedValue({});

      await service.enable2FA(1);

      expect(mockPrisma.usuario.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ twoFactorEnabled: false }) }),
      );
    });
  });

  describe('verify2FA', () => {
    it('activa 2FA la primera vez que se envía un código válido', async () => {
      const secret = authenticator.generateSecret();
      mockPrisma.usuario.findUnique.mockResolvedValue({ id: 1, twoFactorSecret: secret, twoFactorEnabled: false });
      mockPrisma.usuario.update.mockResolvedValue({});

      const token = authenticator.generate(secret);
      const result = await service.verify2FA(1, token);

      expect(result.activated).toBe(true);
      expect(mockPrisma.usuario.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { twoFactorEnabled: true } }),
      );
    });

    it('rechaza un código inválido', async () => {
      const secret = authenticator.generateSecret();
      mockPrisma.usuario.findUnique.mockResolvedValue({ id: 1, twoFactorSecret: secret, twoFactorEnabled: false });

      await expect(service.verify2FA(1, '000000')).rejects.toThrow(UnauthorizedException);
    });

    it('rechaza si el usuario nunca llamó a enable2FA', async () => {
      mockPrisma.usuario.findUnique.mockResolvedValue({ id: 1, twoFactorSecret: null, twoFactorEnabled: false });

      await expect(service.verify2FA(1, '123456')).rejects.toThrow(BadRequestException);
    });
  });

  describe('disable2FA', () => {
    it('limpia el secreto y desactiva la bandera', async () => {
      mockPrisma.usuario.update.mockResolvedValue({});

      await service.disable2FA(1);

      expect(mockPrisma.usuario.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { twoFactorEnabled: false, twoFactorSecret: null },
      });
    });
  });
});
