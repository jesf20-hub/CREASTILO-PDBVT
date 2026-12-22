import { Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { generateTotpSecret, buildOtpAuthUrl, verifyTotpToken } from '../common/utils/totp.util';

@Injectable()
export class SeguridadService {
  private inactivityMinutes = 30;
  constructor(private prisma: PrismaService) {}

  // ==================== 2FA ====================
  // Secreto en base32 vía otplib (RFC 6238) — compatible con Google Authenticator /
  // Authy / cualquier app estándar. Ver docs/vault/Decisiones para el porqué del cambio.

  async enable2FA(userId: number) {
    const user = await this.prisma.usuario.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('Usuario no encontrado');

    const secret = generateTotpSecret();
    // Queda en estado "pendiente de confirmar": no se activa hasta que verify2FA
    // reciba un código válido — así no se puede bloquear a nadie con un QR mal leído.
    await this.prisma.usuario.update({
      where: { id: userId },
      data: { twoFactorSecret: secret, twoFactorEnabled: false },
    });
    return { secret, qrUrl: buildOtpAuthUrl(user.username, secret) };
  }

  async verify2FA(userId: number, token: string) {
    const user = await this.prisma.usuario.findUnique({ where: { id: userId } });
    if (!user?.twoFactorSecret) throw new BadRequestException('2FA no ha sido inicializado para este usuario');

    const valid = verifyTotpToken(user.twoFactorSecret, token);
    if (!valid) throw new UnauthorizedException('Token 2FA inválido');

    if (!user.twoFactorEnabled) {
      await this.prisma.usuario.update({ where: { id: userId }, data: { twoFactorEnabled: true } });
      return { valid: true, activated: true, message: '2FA activado' };
    }
    return { valid: true, activated: false };
  }

  async disable2FA(userId: number) {
    await this.prisma.usuario.update({ where: { id: userId }, data: { twoFactorEnabled: false, twoFactorSecret: null } });
    return { message: '2FA desactivado' };
  }

  // ==================== LOG DE ACCESOS ====================

  async logAccess(userId: number, ip: string, userAgent: string, action: string) {
    return this.prisma.accesoLog.create({ data: { usuarioId: userId, ipAddress: ip, userAgent, accion: action } });
  }

  async getAccessLog(query: { userId?: number; page?: number; limit?: number }) {
    const where: any = {};
    if (query.userId) where.usuarioId = +query.userId;
    const page = Number(query.page) || 1; const limit = Number(query.limit) || 50;
    const [data, total] = await Promise.all([
      this.prisma.accesoLog.findMany({ where, skip: (page - 1) * limit, take: limit, include: { usuario: { select: { username: true, nombre: true } } }, orderBy: { createdAt: 'desc' } }),
      this.prisma.accesoLog.count({ where }),
    ]);
    return { data, total, page, limit };
  }

  // ==================== BLOQUEO POR INACTIVIDAD ====================

  async checkInactivity(userId: number) {
    const lastAccess = await this.prisma.accesoLog.findFirst({ where: { usuarioId: userId }, orderBy: { createdAt: 'desc' } });
    if (!lastAccess) return { active: true };
    const inactiveMs = Date.now() - new Date(lastAccess.createdAt).getTime();
    const inactiveMin = inactiveMs / 60000;
    return {
      active: inactiveMin < this.inactivityMinutes,
      lastActivity: lastAccess.createdAt,
      inactiveMinutes: Math.round(inactiveMin),
      lockedOut: inactiveMin >= this.inactivityMinutes,
    };
  }

  async unlockUser(userId: number) {
    await this.prisma.usuario.update({ where: { id: userId }, data: { bloqueadoHasta: null, intentosFallidos: 0 } });
    return { message: 'Usuario desbloqueado' };
  }
}
