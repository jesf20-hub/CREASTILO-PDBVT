import { Module } from '@nestjs/common';
import { PospdvController } from './pospdv.controller';
import { PospdvService } from './pospdv.service';
import { CajaEquipoController } from './caja-equipo.controller';
import { CajaEquipoService } from './caja-equipo.service';
import { PrismaModule } from '../prisma/prisma.module';
import { SalesModule } from '../sales/sales.module';

@Module({
  imports: [PrismaModule, SalesModule],
  controllers: [CajaEquipoController, PospdvController],
  providers: [PospdvService, CajaEquipoService],
  exports: [PospdvService],
})
export class PospdvModule {}
