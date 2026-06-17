import { Module } from '@nestjs/common';
import { SolicitudesCompraController } from './solicitudes-compra.controller';
import { SolicitudesCompraService } from './solicitudes-compra.service';

@Module({
  controllers: [SolicitudesCompraController],
  providers: [SolicitudesCompraService],
})
export class SolicitudesCompraModule {}
