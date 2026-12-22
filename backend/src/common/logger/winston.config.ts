import * as winston from 'winston';
import 'winston-daily-rotate-file';
import { utilities as nestWinstonUtils } from 'nest-winston';

// Logging estructurado con rotación a archivo. Antes el proyecto solo usaba
// `Logger` de Nest → consola, sin persistencia — cualquier incidente ocurrido
// fuera de una sesión con terminal abierta se perdía. Ver docs/vault/Roadmap.md.
//
// - Consola: formato legible y coloreado, para desarrollo
// - `logs/app-YYYY-MM-DD.log`: todos los niveles, JSON, rotación diaria, 14 días de retención
// - `logs/error-YYYY-MM-DD.log`: solo errores, mismo esquema de rotación, para grep rápido
const isProd = process.env.NODE_ENV === 'production';

const fileFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.json(),
);

export const winstonLoggerOptions: winston.LoggerOptions = {
  level: process.env.LOG_LEVEL || (isProd ? 'info' : 'debug'),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.ms(),
        nestWinstonUtils.format.nestLike('ERP', { prettyPrint: true, colors: true }),
      ),
    }),
    new (winston.transports as any).DailyRotateFile({
      dirname: 'logs',
      filename: 'app-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      maxSize: '20m',
      maxFiles: '14d',
      format: fileFormat,
    }),
    new (winston.transports as any).DailyRotateFile({
      dirname: 'logs',
      filename: 'error-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      level: 'error',
      maxSize: '20m',
      maxFiles: '30d',
      format: fileFormat,
    }),
  ],
};
