import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { generateTotpSecret } from '../common/utils/totp.util';
import { authenticator } from 'otplib';

describe('AuthService', () => {
  let service: AuthService;
  const mockPrisma = {
    usuario: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    refreshToken: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  };

  const baseUser = {
    id: 1,
    username: 'admin',
    email: 'admin@erp.com',
    passwordHash: '',
    nombre: 'Admin',
    apellidos: 'Sistema',
    sucursalId: 1,
    almacenId: 1,
    estatus: 'ACTIVO',
    bloqueadoHasta: null as Date | null,
    intentosFallidos: 0,
    debeCambiarPassword: false,
    roles: [{ rol: { id: 1, nombre: 'ADMIN', nivel: 1 } }],
  };

  beforeAll(async () => {
    baseUser.passwordHash = await bcrypt.hash('Admin123!', 4); // rounds bajos: test rápido
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: { sign: jest.fn().mockReturnValue('mock-token') } },
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue('test-secret') } },
      ],
    }).compile();
    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('login', () => {
    it('devuelve accessToken y refreshToken con credenciales correctas', async () => {
      mockPrisma.usuario.findFirst.mockResolvedValue({ ...baseUser });
      mockPrisma.usuario.update.mockResolvedValue({});
      mockPrisma.refreshToken.create.mockResolvedValue({});

      const result = await service.login({ username: 'admin', password: 'Admin123!' } as any);

      expect(result.accessToken).toBe('mock-token');
      expect(result.refreshToken).toBeDefined();
      expect(result.user.username).toBe('admin');
      // el intento exitoso debe resetear el contador de intentos fallidos
      expect(mockPrisma.usuario.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ intentosFallidos: 0 }) }),
      );
    });

    it('rechaza cuando el usuario no existe', async () => {
      mockPrisma.usuario.findFirst.mockResolvedValue(null);

      await expect(service.login({ username: 'no-existe', password: 'x' } as any))
        .rejects.toThrow(UnauthorizedException);
    });

    it('rechaza cuando la cuenta está bloqueada temporalmente', async () => {
      const bloqueado = { ...baseUser, bloqueadoHasta: new Date(Date.now() + 60_000) };
      mockPrisma.usuario.findFirst.mockResolvedValue(bloqueado);

      await expect(service.login({ username: 'admin', password: 'Admin123!' } as any))
        .rejects.toThrow('Cuenta bloqueada temporalmente');
    });

    it('rechaza contraseña incorrecta e incrementa intentosFallidos', async () => {
      mockPrisma.usuario.findFirst.mockResolvedValue({ ...baseUser, intentosFallidos: 0 });
      mockPrisma.usuario.update.mockResolvedValue({});

      await expect(service.login({ username: 'admin', password: 'incorrecta' } as any))
        .rejects.toThrow('Credenciales inválidas');

      expect(mockPrisma.usuario.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { intentosFallidos: { increment: 1 } } }),
      );
    });

    it('bloquea la cuenta 15 minutos tras el 5to intento fallido', async () => {
      // intentosFallidos ya en 4 -> este intento es el 5to
      mockPrisma.usuario.findFirst.mockResolvedValue({ ...baseUser, intentosFallidos: 4 });
      mockPrisma.usuario.update.mockResolvedValue({});

      await expect(service.login({ username: 'admin', password: 'incorrecta' } as any))
        .rejects.toThrow('Cuenta bloqueada por 15 minutos');

      expect(mockPrisma.usuario.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ intentosFallidos: 0, bloqueadoHasta: expect.any(Date) }),
        }),
      );
    });

    // Regresión: antes el login no verificaba 2FA en absoluto, aunque el usuario
    // lo tuviera activado — ver docs/vault/Decisiones (ADR de esta sesión).
    describe('con 2FA activado', () => {
      // baseUser.passwordHash se calcula en el beforeAll de arriba (async bcrypt.hash) —
      // por eso el spread de `user2FA` se arma dentro de cada it(), no a nivel de
      // describe: a nivel de describe correría antes de que beforeAll termine y
      // capturaría passwordHash aún vacío.
      const secret = generateTotpSecret();
      const build2FAUser = () => ({ ...baseUser, twoFactorEnabled: true, twoFactorSecret: secret });

      it('rechaza el login sin totpToken con el mensaje 2FA_REQUIRED', async () => {
        mockPrisma.usuario.findFirst.mockResolvedValue(build2FAUser());

        await expect(service.login({ username: 'admin', password: 'Admin123!' } as any))
          .rejects.toThrow('2FA_REQUIRED');
      });

      it('rechaza un totpToken inválido', async () => {
        mockPrisma.usuario.findFirst.mockResolvedValue(build2FAUser());

        await expect(
          service.login({ username: 'admin', password: 'Admin123!', totpToken: '000000' } as any),
        ).rejects.toThrow('Token 2FA inválido');
      });

      it('permite el login con un totpToken válido', async () => {
        mockPrisma.usuario.findFirst.mockResolvedValue(build2FAUser());
        mockPrisma.usuario.update.mockResolvedValue({});
        mockPrisma.refreshToken.create.mockResolvedValue({});

        const validToken = authenticator.generate(secret);
        const result = await service.login({ username: 'admin', password: 'Admin123!', totpToken: validToken } as any);

        expect(result.accessToken).toBe('mock-token');
      });
    });
  });

  describe('refresh', () => {
    it('rechaza un refresh token inexistente o revocado', async () => {
      mockPrisma.refreshToken.findFirst.mockResolvedValue(null);

      await expect(service.refresh('token-invalido')).rejects.toThrow(UnauthorizedException);
    });

    it('rechaza si el usuario asociado ya no está activo', async () => {
      mockPrisma.refreshToken.findFirst.mockResolvedValue({ id: 1, usuarioId: 1, revoked: false });
      mockPrisma.usuario.findUnique.mockResolvedValue({ ...baseUser, estatus: 'INACTIVO' });

      await expect(service.refresh('token-valido')).rejects.toThrow('Usuario no activo');
    });

    it('rota el refresh token y devuelve uno nuevo cuando todo es válido', async () => {
      mockPrisma.refreshToken.findFirst.mockResolvedValue({ id: 1, usuarioId: 1, revoked: false });
      mockPrisma.usuario.findUnique.mockResolvedValue({ ...baseUser });
      mockPrisma.refreshToken.update.mockResolvedValue({});
      mockPrisma.refreshToken.create.mockResolvedValue({});

      const result = await service.refresh('token-valido');

      expect(result.accessToken).toBe('mock-token');
      expect(result.refreshToken).toBeDefined();
      // el token viejo debe revocarse, no reutilizarse
      expect(mockPrisma.refreshToken.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 1 }, data: { revoked: true } }),
      );
    });
  });
});
