import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { MotivosController } from './motivos.controller';
import { MotivosService } from './motivos.service';

@Module({
  imports: [PrismaModule],
  controllers: [MotivosController],
  providers: [MotivosService],
})
export class MotivosModule {}
