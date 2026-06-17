import { Module } from '@nestjs/common';
import { PospdvController } from './pospdv.controller';
import { PospdvService } from './pospdv.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [PospdvController],
  providers: [PospdvService],
  exports: [PospdvService],
})
export class PospdvModule {}
