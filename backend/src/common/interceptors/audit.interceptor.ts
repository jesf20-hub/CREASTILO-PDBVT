import { Injectable, NestInterceptor, ExecutionContext, CallHandler, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, tap } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service';
import { AUDIT_KEY } from '../decorators/audit.decorator';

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
    const url = request.url;

    const bodyBefore = method !== 'GET' ? request.body : undefined;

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
              datosAnteriores: method === 'PUT' || method === 'PATCH' ? bodyBefore : undefined,
              datosNuevos: bodyBefore,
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
