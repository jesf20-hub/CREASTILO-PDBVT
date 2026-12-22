import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NominaController } from './nomina.controller';
import { NominaService } from './nomina.service';

@Module({
  imports: [PrismaModule],
  controllers: [NominaController],
  providers: [NominaService],
})
export class NominaModule {}
