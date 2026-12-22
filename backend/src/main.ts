import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { WinstonModule } from 'nest-winston';
import { AppModule } from './app.module';
import { validateEnv } from './common/utils/env-validation';
import { winstonLoggerOptions } from './common/logger/winston.config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import * as express from 'express';
import { bloqueoTienda } from './sync/bloqueo-tienda';
import { modoServidor, validarModo } from './sync/modo';

async function bootstrap() {
  validateEnv();
  validarModo();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: WinstonModule.createLogger(winstonLoggerOptions),
  });
  const logger = new Logger('Bootstrap');

  app.setGlobalPrefix('api/v1');

  app.enableCors({
    origin: process.env.CORS_ORIGINS?.split(',') || '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  const config = new DocumentBuilder()
    .setTitle('ERP Abarrotes API')
    .setDescription('API REST del sistema ERP para comercializadora de abarrotes')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  // Por defecto asume que backend/ y frontend/ son carpetas hermanas (así
  // es en desarrollo local: dist/src/main.js -> ../../../frontend/dist).
  // En el contenedor Docker de producción esto no aplica — WORKDIR es /app
  // y no hay una carpeta "backend/" de por medio, así que las tres ".."
  // se salen por completo de /app. FRONTEND_DIST_PATH permite fijar la
  // ruta real (docker-compose.prod.yml la define en /app/frontend/dist,
  // que es donde monta el volumen). Bug encontrado corriendo
  // docker-compose.prod.yml de verdad — ver docs/vault/Roadmap.md.
  const frontendDist =
    process.env.FRONTEND_DIST_PATH || join(__dirname, '..', '..', '..', 'frontend', 'dist');

  const rawApp = app.getHttpAdapter().getInstance();
  // Sincronización de tiendas (ADR-014): los envíos de la tienda pesan más que el límite
  // normal de 100 kB; y en una tienda los catálogos no se editan.
  // (Envuelto: si Nest ve un "jsonParser" ya registrado, no pone el suyo para el resto.)
  const jsonSync = express.json({ limit: '20mb' });
  rawApp.use('/api/v1/sync/nube', (req, res, next) => jsonSync(req, res, next));
  rawApp.use(bloqueoTienda);
  rawApp.use('/assets', express.static(join(frontendDist, 'assets'), { maxAge: '30d' }));
  rawApp.use('/productos', express.static(join(frontendDist, '..', 'public', 'productos'), { maxAge: '7d' }));
  rawApp.get('/sw.js', (req, res) => res.sendFile(join(frontendDist, '..', 'public', 'sw.js')));
  rawApp.get('/manifest.json', (req, res) => res.sendFile(join(frontendDist, '..', 'public', 'manifest.json')));
  rawApp.use((req, res, next) => {
    if (req.method !== 'GET' ||
      req.path.startsWith('/api') ||
      req.path.startsWith('/socket.io') ||
      req.path.startsWith('/notifications') ||
      req.path.startsWith('/sw.js') ||
      req.path.startsWith('/manifest.json') ||
      req.path.startsWith('/productos/')) {
      return next();
    }
    res.sendFile(join(frontendDist, 'index.html'));
  });

  const port = process.env.PORT || 3000;
  await app.listen(port);
  logger.log(`Servidor iniciado en puerto ${port} (modo ${modoServidor()})`);
  logger.log(`Documentacion: http://localhost:${port}/api/docs`);
}
bootstrap();
