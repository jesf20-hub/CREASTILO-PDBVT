import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AutorizacionesController } from './autorizaciones.controller';
import { AutorizacionesService } from './autorizaciones.service';

@Module({
  imports: [PrismaModule],
  controllers: [AutorizacionesController],
  providers: [AutorizacionesService],
})
export class AutorizacionesModule {}
