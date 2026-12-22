import { Module } from '@nestjs/common';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';
import { FacturacionService } from './facturacion.service';
import { VentaEngineService } from './venta-engine.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [SalesController],
  providers: [SalesService, FacturacionService, VentaEngineService],
  exports: [SalesService, VentaEngineService],
})
export class SalesModule {}
