import { Test, TestingModule } from '@nestjs/testing';
import { HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RateLimitGuard } from './rate-limit.guard';

// El roadmap decía "rate limiting pendiente en /auth" — en realidad ya estaba
// implementado (RateLimitGuard + @RateLimit en login/refresh/forgot-password/
// reset-password) pero nunca tuvo un test. Corregido en docs/vault/Roadmap.md.
describe('RateLimitGuard', () => {
  let guard: RateLimitGuard;
  let reflector: Reflector;

  function makeContext(ip: string, handlerName = 'login') {
    const handler = { name: handlerName };
    return {
      getHandler: () => handler,
      switchToHttp: () => ({ getRequest: () => ({ ip }) }),
    } as any;
  }

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [RateLimitGuard],
    }).compile();
    guard = module.get<RateLimitGuard>(RateLimitGuard);
    reflector = module.get<Reflector>(Reflector);
  });

  it('permite solicitudes dentro del límite configurado', () => {
    jest.spyOn(reflector, 'get').mockImplementation((key: string) => (key === 'rateLimit' ? 3 : 60000));

    expect(guard.canActivate(makeContext('1.1.1.1'))).toBe(true);
    expect(guard.canActivate(makeContext('1.1.1.1'))).toBe(true);
    expect(guard.canActivate(makeContext('1.1.1.1'))).toBe(true);
  });

  it('rechaza la solicitud que excede el límite por IP+endpoint', () => {
    jest.spyOn(reflector, 'get').mockImplementation((key: string) => (key === 'rateLimit' ? 2 : 60000));

    guard.canActivate(makeContext('2.2.2.2'));
    guard.canActivate(makeContext('2.2.2.2'));

    expect(() => guard.canActivate(makeContext('2.2.2.2'))).toThrow(HttpException);
  });

  it('el límite es independiente por IP', () => {
    jest.spyOn(reflector, 'get').mockImplementation((key: string) => (key === 'rateLimit' ? 1 : 60000));

    guard.canActivate(makeContext('3.3.3.3'));
    // otra IP, mismo endpoint — no debe verse afectada por el conteo de 3.3.3.3
    expect(guard.canActivate(makeContext('4.4.4.4'))).toBe(true);
  });

  it('el límite es independiente por endpoint (handler)', () => {
    jest.spyOn(reflector, 'get').mockImplementation((key: string) => (key === 'rateLimit' ? 1 : 60000));

    guard.canActivate(makeContext('5.5.5.5', 'login'));
    // mismo IP, otro endpoint — no debe compartir el contador
    expect(guard.canActivate(makeContext('5.5.5.5', 'refresh'))).toBe(true);
  });

  it('bloquea una IP completa tras superar el límite global (anti fuerza-bruta distribuida)', () => {
    jest.spyOn(reflector, 'get').mockImplementation((key: string) => (key === 'rateLimit' ? 1000 : 60000));

    // Agota el límite global de 100 intentos en 15 min, pegándole a endpoints distintos
    for (let i = 0; i < 100; i++) {
      guard.canActivate(makeContext('6.6.6.6', `handler-${i}`));
    }

    expect(guard.isBlocked('6.6.6.6')).toBe(true);
    expect(() => guard.canActivate(makeContext('6.6.6.6', 'handler-nuevo'))).toThrow(HttpException);
  });
});
