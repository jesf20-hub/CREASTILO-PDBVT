import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as crypto from 'crypto';

@Injectable()
export class SeguridadService {
  private inactivityMinutes = 30;
  constructor(private prisma: PrismaService) {}

  // ==================== 2FA ====================

  async enable2FA(userId: number) {
    const secret = crypto.randomBytes(20).toString('hex');
    await this.prisma.usuario.update({ where: { id: userId }, data: { twoFactorSecret: secret, twoFactorEnabled: true } });
    return { secret, qrUrl: `otpauth://totp/ERP:${userId}?secret=${secret}&issuer=ERPAbarrotes` };
  }

  async verify2FA(userId: number, token: string) {
    const user = await this.prisma.usuario.findUnique({ where: { id: userId } });
    if (!user?.twoFactorSecret || !user.twoFactorEnabled) return true;
    const valid = this.verifyTOTP(user.twoFactorSecret, token);
    if (!valid) throw new UnauthorizedException('Token 2FA invalido');
    return true;
  }

  async disable2FA(userId: number) {
    await this.prisma.usuario.update({ where: { id: userId }, data: { twoFactorEnabled: false, twoFactorSecret: null } });
    return { message: '2FA desactivado' };
  }

  private verifyTOTP(secret: string, token: string): boolean {
    // TOTP verification (simplified - in production use 'otplib' or 'speakeasy')
    const now = Math.floor(Date.now() / 30000);
    for (let i = -1; i <= 1; i++) {
      const expected = this.generateTOTP(secret, now + i);
      if (expected === token) return true;
    }
    return false;
  }

  private generateTOTP(secret: string, counter: number): string {
    const hmac = crypto.createHmac('sha1', Buffer.from(secret, 'hex'));
    hmac.update(Buffer.from(this.intToBytes(counter)));
    const hash = hmac.digest();
    const offset = hash[hash.length - 1] & 0xf;
    const binary = ((hash[offset] & 0x7f) << 24) | ((hash[offset + 1] & 0xff) << 16) | ((hash[offset + 2] & 0xff) << 8) | (hash[offset + 3] & 0xff);
    return String(binary % 1000000).padStart(6, '0');
  }

  private intToBytes(num: number): Buffer {
    const buf = Buffer.alloc(8);
    buf.writeBigInt64BE(BigInt(num));
    return buf;
  }

  // ==================== LOG DE ACCESOS ====================

  async logAccess(userId: number, ip: string, userAgent: string, action: string) {
    return this.prisma.accesoLog.create({ data: { usuarioId: userId, ipAddress: ip, userAgent, accion: action } });
  }

  async getAccessLog(query: { userId?: number; page?: number; limit?: number }) {
    const where: any = {};
    if (query.userId) where.usuarioId = +query.userId;
    const page = query.page || 1; const limit = query.limit || 50;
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
