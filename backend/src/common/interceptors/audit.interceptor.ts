import { Injectable, NestInterceptor, ExecutionContext, CallHandler, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, tap } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service';
import { AUDIT_KEY } from '../decorators/audit.decorator';

// Claves que nunca deben llegar a la bitácora en texto plano, sin importar el endpoint.
// 'pass'/'pwd' cubren campos cortos como el `pass` de EmailConfiguracion —
// "password" como substring no los detectaba (ver ADR-008).
const SENSITIVE_KEYS = [
  'password', 'pass', 'pwd', 'contrasena', 'contraseña', 'passwordActual', 'passwordNuevo',
  'token', 'refreshToken', 'accessToken', 'secret', 'twoFactorSecret', 'apiKey', 'csd',
  'pinSupervisor',
];
// Claves cortas que como subcadena taparían campos inocentes ("pin" está en "shipping").
const SENSITIVE_EXACT = ['pin'];

export function redact(value: any, depth = 0): any {
  if (value === null || value === undefined || depth > 4) return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEYS.some((s) => k.toLowerCase().includes(s.toLowerCase())) || SENSITIVE_EXACT.includes(k.toLowerCase())
        ? '[REDACTED]'
        : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(
    private reflector: Reflector,
    private prisma: PrismaService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const auditMeta = this.reflector.get(AUDIT_KEY, context.getHandler());
    if (!auditMeta) return next.handle();

    const request = context.switchToHttp().getRequest();
    const user = request.user;
    const method = request.method;

    const bodyRedacted = method !== 'GET' ? redact(request.body) : undefined;

    return next.handle().pipe(
      tap(async (responseData) => {
        try {
          let recursoId: number | undefined;
          if (method === 'POST' && responseData?.id) recursoId = responseData.id;
          else if (request.params?.id) recursoId = parseInt(request.params.id);
          else if (request.body?.id) recursoId = request.body.id;

          await this.prisma.auditorium.create({
            data: {
              usuarioId: user?.id || null,
              username: user?.username || 'anonymous',
              ipAddress: request.ip,
              userAgent: request.headers['user-agent'] || null,
              accion: auditMeta.accion,
              recursoTipo: auditMeta.recursoTipo,
              recursoId,
              // No se registra "datos anteriores": el interceptor solo ve el body de la
              // request, que ES el estado nuevo — guardarlo dos veces daría una falsa
              // sensación de tener un diff. Un before/after real requeriría leer el
              // registro antes de mutarlo, que corresponde al servicio, no al interceptor.
              datosNuevos: bodyRedacted,
              nivel: auditMeta.nivel || 'INFO',
            },
          });
        } catch (err) {
          this.logger.error(`Error al guardar auditoría: ${err}`);
        }
      }),
    );
  }
}
