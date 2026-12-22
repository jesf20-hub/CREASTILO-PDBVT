import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('GlobalException');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Error interno del servidor';
    let errors: any = undefined;
    // Datos extra para el frontend, p. ej. AUTORIZACION_REQUERIDA (pedir PIN de supervisor).
    let extra: Record<string, unknown> = {};

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exRes = exception.getResponse();
      if (typeof exRes === 'string') {
        message = exRes;
      } else if (typeof exRes === 'object') {
        const obj = exRes as any;
        message = obj.message || message;
        if (obj.codigo) extra = { codigo: obj.codigo, accion: obj.accion, detalle: obj.detalle };
        if (Array.isArray(obj.message)) {
          errors = obj.message;
          message = 'Error de validación';
        }
      }
    } else if (exception instanceof Error) {
      message = exception.message;
    }

    const body = {
      success: false,
      message,
      errors,
      ...extra,
      timestamp: new Date().toISOString(),
      path: request.url,
    };

    if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(`${request.method} ${request.url} - ${message}`, exception instanceof Error ? exception.stack : '');
    }

    response.status(status).json(body);
  }
}
