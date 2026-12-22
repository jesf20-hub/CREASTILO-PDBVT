import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TraspasosController } from './traspasos.controller';
import { TraspasosService } from './traspasos.service';

@Module({
  imports: [PrismaModule],
  controllers: [TraspasosController],
  providers: [TraspasosService],
})
export class TraspasosModule {}
