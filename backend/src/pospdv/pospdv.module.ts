import { Module } from '@nestjs/common';
import { PospdvController } from './pospdv.controller';
import { PospdvService } from './pospdv.service';
import { PrismaModule } from '../prisma/prisma.module';
import { SalesModule } from '../sales/sales.module';

@Module({
  imports: [PrismaModule, SalesModule],
  controllers: [PospdvController],
  providers: [PospdvService],
  exports: [PospdvService],
})
export class PospdvModule {}
