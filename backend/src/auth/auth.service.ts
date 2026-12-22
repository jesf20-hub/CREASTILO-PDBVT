import { Injectable, UnauthorizedException, ConflictException, BadRequestException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto, ChangePasswordDto } from './dto/login.dto';
import { verifyTotpToken } from '../common/utils/totp.util';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async login(dto: LoginDto) {
    const user = await this.prisma.usuario.findFirst({
      where: {
        OR: [
          { username: dto.username },
          { email: dto.username },
        ],
        estatus: 'ACTIVO',
      },
      include: {
        roles: {
          include: { rol: true },
        },
      },
    });

    if (!user) throw new UnauthorizedException('Credenciales inválidas');

    if (user.bloqueadoHasta && user.bloqueadoHasta > new Date()) {
      throw new UnauthorizedException('Cuenta bloqueada temporalmente');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      await this.prisma.usuario.update({
        where: { id: user.id },
        data: { intentosFallidos: { increment: 1 } },
      });

      if (user.intentosFallidos + 1 >= 5) {
        await this.prisma.usuario.update({
          where: { id: user.id },
          data: {
            bloqueadoHasta: new Date(Date.now() + 15 * 60 * 1000),
            intentosFallidos: 0,
          },
        });
        throw new UnauthorizedException('Cuenta bloqueada por 15 minutos');
      }

      throw new UnauthorizedException('Credenciales inválidas');
    }

    if (user.twoFactorEnabled) {
      if (!dto.totpToken) {
        throw new UnauthorizedException('2FA_REQUIRED');
      }
      if (!user.twoFactorSecret || !verifyTotpToken(user.twoFactorSecret, dto.totpToken)) {
        throw new UnauthorizedException('Token 2FA inválido');
      }
    }

    await this.prisma.usuario.update({
      where: { id: user.id },
      data: {
        intentosFallidos: 0,
        ultimoAcceso: new Date(),
        bloqueadoHasta: null,
      },
    });

    const payload = {
      sub: user.id,
      username: user.username,
      email: user.email,
    };

    const roles = user.roles.map((ur) => ({
      id: ur.rol.id,
      nombre: ur.rol.nombre,
      nivel: ur.rol.nivel,
    }));

    const refreshToken = await this.generateRefreshToken(user.id);

    return {
      accessToken: this.jwtService.sign(payload),
      refreshToken,
      debeCambiarPassword: user.debeCambiarPassword ?? false,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        nombre: user.nombre,
        apellidos: user.apellidos,
        sucursalId: user.sucursalId,
        almacenId: user.almacenId,
        roles,
      },
    };
  }

  async refresh(refreshToken: string) {
    const stored = await this.prisma.refreshToken.findFirst({
      where: { token: refreshToken, revoked: false, expiresAt: { gte: new Date() } },
    });

    if (!stored) throw new UnauthorizedException('Refresh token inválido');

    const user = await this.prisma.usuario.findUnique({
      where: { id: stored.usuarioId },
      include: { roles: { include: { rol: true } } },
    });

    if (!user || user.estatus !== 'ACTIVO') {
      throw new UnauthorizedException('Usuario no activo');
    }

    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revoked: true },
    });

    const payload = { sub: user.id, username: user.username, email: user.email };
    const newRefreshToken = await this.generateRefreshToken(user.id);

    return {
      accessToken: this.jwtService.sign(payload),
      refreshToken: newRefreshToken,
    };
  }

  async getProfile(userId: number) {
    const user = await this.prisma.usuario.findUnique({
      where: { id: userId },
      select: {
        id: true, username: true, email: true, nombre: true, apellidos: true,
        telefono: true, avatarUrl: true, sucursalId: true, almacenId: true, ultimoAcceso: true,
        roles: {
          select: {
            rol: {
              select: {
                id: true, nombre: true,
                permisos: { select: { permiso: { select: { id: true, nombre: true, recurso: true, accion: true } } } },
              },
            },
          },
        },
        sucursal: { select: { id: true, nombre: true, codigo: true } },
        almacen: { select: { id: true, nombre: true, codigo: true } },
      },
    });

    if (!user) throw new UnauthorizedException('Usuario no encontrado');

    const roles = user.roles.map((ur) => ({
      id: ur.rol.id,
      nombre: ur.rol.nombre,
      permisos: ur.rol.permisos.map((rp) => rp.permiso),
    }));

    return { ...user, roles };
  }

  async logout(userId: number) {
    await this.prisma.refreshToken.updateMany({
      where: { usuarioId: userId, revoked: false },
      data: { revoked: true },
    });
  }

  async logoutAll(userId: number) {
    await this.prisma.refreshToken.updateMany({
      where: { usuarioId: userId, revoked: false },
      data: { revoked: true },
    });
    return { message: 'Sesiones cerradas en todos los dispositivos' };
  }

  async changePassword(userId: number, dto: ChangePasswordDto) {
    const user = await this.prisma.usuario.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('Usuario no encontrado');

    const isPasswordValid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!isPasswordValid) throw new UnauthorizedException('Contraseña actual incorrecta');

    const newPasswordHash = await bcrypt.hash(dto.newPassword, 10);

    await this.prisma.usuario.update({
      where: { id: userId },
      data: {
        passwordHash: newPasswordHash,
        debeCambiarPassword: false,
      },
    });

    await this.prisma.refreshToken.updateMany({
      where: { usuarioId: userId, revoked: false },
      data: { revoked: true },
    });

    return { message: 'Contraseña actualizada exitosamente' };
  }

  async forgotPassword(emailOrUsername: string) {
    const user = await this.prisma.usuario.findFirst({
      where: { OR: [{ email: emailOrUsername }, { username: emailOrUsername }] },
    });
    if (!user) return { message: 'Si el usuario existe, recibira un enlace de recuperacion' };

    const token = require('crypto').randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + 30 * 60 * 1000);

    await this.prisma.usuario.update({
      where: { id: user.id },
      data: { resetToken: token, resetTokenExpires: expires },
    });

    this.logger.log(`Password reset token generated for ${user.username}`);

    return { message: 'Token de recuperacion generado', resetToken: token, expiresIn: '30 minutos' };
  }

  async resetPassword(token: string, newPassword: string) {
    const user = await this.prisma.usuario.findFirst({
      where: { resetToken: token, resetTokenExpires: { gt: new Date() } },
    });
    if (!user) throw new BadRequestException('Token invalido o expirado');

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.usuario.update({
      where: { id: user.id },
      data: {
        passwordHash,
        resetToken: null,
        resetTokenExpires: null,
        intentosFallidos: 0,
        bloqueadoHasta: null,
      },
    });

    await this.prisma.refreshToken.updateMany({
      where: { usuarioId: user.id, revoked: false },
      data: { revoked: true },
    });

    return { message: 'Contraseña restablecida exitosamente' };
  }

  private async generateRefreshToken(userId: number): Promise<string> {
    const token = require('crypto').randomBytes(64).toString('hex');
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await this.prisma.refreshToken.create({
      data: { usuarioId: userId, token, expiresAt },
    });

    return token;
  }
}
