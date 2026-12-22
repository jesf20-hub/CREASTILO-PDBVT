import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PreciosController } from './precios.controller';
import { PreciosService } from './precios.service';

/** Global: productos y precios masivos anotan el historial con PreciosService. */
@Global()
@Module({
  imports: [PrismaModule],
  controllers: [PreciosController],
  providers: [PreciosService],
  exports: [PreciosService],
})
export class PreciosModule {}
