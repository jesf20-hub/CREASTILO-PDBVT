import { Injectable, CanActivate, ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private store = new Map<string, RateLimitEntry>();
  private ipBlockStore = new Map<string, RateLimitEntry>();
  private readonly IP_BLOCK_LIMIT = 100;
  private readonly IP_BLOCK_WINDOW = 15 * 60 * 1000;

  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const limit = this.reflector.get<number>('rateLimit', context.getHandler()) || 60;
    const windowMs = this.reflector.get<number>('rateLimitWindow', context.getHandler()) || 60000;

    const request = context.switchToHttp().getRequest();
    const ip = request.ip || request.connection?.remoteAddress || 'unknown';
    const key = `${ip}:${context.getHandler().name}`;

    if (this.isBlocked(ip)) {
      throw new HttpException('Demasiadas solicitudes. Intente más tarde.', HttpStatus.TOO_MANY_REQUESTS);
    }

    this.trackGlobalAttempt(ip);

    const now = Date.now();
    const entry = this.store.get(key);

    if (!entry || entry.resetAt < now) {
      this.store.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }

    if (entry.count >= limit) {
      throw new HttpException('Demasiadas solicitudes. Intente más tarde.', HttpStatus.TOO_MANY_REQUESTS);
    }

    entry.count++;
    return true;
  }

  private trackGlobalAttempt(ip: string): void {
    const now = Date.now();
    const entry = this.ipBlockStore.get(ip);

    if (!entry || entry.resetAt < now) {
      this.ipBlockStore.set(ip, { count: 1, resetAt: now + this.IP_BLOCK_WINDOW });
    } else {
      entry.count++;
    }
  }

  isBlocked(ip: string): boolean {
    const entry = this.ipBlockStore.get(ip);
    if (!entry) return false;
    if (entry.resetAt < Date.now()) {
      this.ipBlockStore.delete(ip);
      return false;
    }
    return entry.count >= this.IP_BLOCK_LIMIT;
  }
}
