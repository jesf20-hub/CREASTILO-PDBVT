import { Module } from '@nestjs/common';
import { ContableController } from './contable.controller';
import { ContableService } from './contable.service';
import { PolizaEngineService } from './poliza-engine.service';
import { PolizasAutoService } from './polizas-auto.service';
import { ContabilidadSatService } from './contabilidad-sat.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [ContableController],
  providers: [ContableService, PolizaEngineService, PolizasAutoService, ContabilidadSatService],
  exports: [ContableService, PolizaEngineService],
})
export class ContableModule {}
