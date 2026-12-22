import { redact } from './audit.interceptor';

// Regresión: el campo `pass` de EmailConfiguracion (ADR-008) no coincidía con
// ningún patrón de SENSITIVE_KEYS ("password" no es substring de "pass") —
// una contraseña SMTP se habría guardado en texto plano en la bitácora.
describe('audit.interceptor — redact()', () => {
  it('redacta un campo llamado exactamente "pass"', () => {
    const result = redact({ host: 'smtp.gmail.com', user: 'a@b.com', pass: 'super-secreto' });
    expect(result.pass).toBe('[REDACTED]');
    expect(result.host).toBe('smtp.gmail.com');
  });

  it('redacta password/token/secret y variantes', () => {
    const result = redact({
      password: 'x', newPassword: 'y', refreshToken: 'z', twoFactorSecret: 'w', apiKey: 'k', normal: 'visible',
    });
    expect(result.password).toBe('[REDACTED]');
    expect(result.newPassword).toBe('[REDACTED]');
    expect(result.refreshToken).toBe('[REDACTED]');
    expect(result.twoFactorSecret).toBe('[REDACTED]');
    expect(result.apiKey).toBe('[REDACTED]');
    expect(result.normal).toBe('visible');
  });

  it('redacta recursivamente dentro de objetos anidados', () => {
    const result = redact({ config: { smtp: { pass: 'oculto' } } });
    expect(result.config.smtp.pass).toBe('[REDACTED]');
  });

  it('redacta dentro de arrays', () => {
    const result = redact([{ pwd: 'a' }, { pwd: 'b' }]);
    expect(result[0].pwd).toBe('[REDACTED]');
    expect(result[1].pwd).toBe('[REDACTED]');
  });

  it('no toca valores no sensibles', () => {
    const result = redact({ folio: 'V001', total: 100.5 });
    expect(result).toEqual({ folio: 'V001', total: 100.5 });
  });
});
