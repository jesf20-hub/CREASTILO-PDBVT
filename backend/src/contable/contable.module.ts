import { Module } from '@nestjs/common';
import { ContableController } from './contable.controller';
import { ContableService } from './contable.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [ContableController],
  providers: [ContableService],
  exports: [ContableService],
})
export class ContableModule {}
