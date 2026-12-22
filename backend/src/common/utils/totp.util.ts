import { authenticator } from 'otplib';

// Envoltorio delgado sobre otplib — la implementación TOTP anterior generaba el
// secreto en hex y lo metía tal cual en una URL otpauth://, que por estándar
// espera el secreto en base32. Google Authenticator / Authy nunca podían leerlo.
// otplib maneja el base32 y el HMAC-SHA1/RFC 6238 correctamente.

export function generateTotpSecret(): string {
  return authenticator.generateSecret();
}

export function buildOtpAuthUrl(accountName: string, secret: string, issuer = 'ERPAbarrotes'): string {
  return authenticator.keyuri(accountName, issuer, secret);
}

export function verifyTotpToken(secret: string, token: string): boolean {
  if (!secret || !token) return false;
  try {
    return authenticator.check(token, secret);
  } catch {
    return false;
  }
}
