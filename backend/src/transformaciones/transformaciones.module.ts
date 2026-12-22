import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TransformacionesController } from './transformaciones.controller';
import { TransformacionesService } from './transformaciones.service';

@Module({
  imports: [PrismaModule],
  controllers: [TransformacionesController],
  providers: [TransformacionesService],
})
export class TransformacionesModule {}
