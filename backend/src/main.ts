import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { validateEnv } from './common/utils/env-validation';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import * as express from 'express';

async function bootstrap() {
  validateEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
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

  const frontendDist = join(__dirname, '..', '..', '..', 'frontend', 'dist');

  const rawApp = app.getHttpAdapter().getInstance();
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
  logger.log(`Servidor iniciado en puerto ${port}`);
  logger.log(`Documentacion: http://localhost:${port}/api/docs`);
}
bootstrap();
