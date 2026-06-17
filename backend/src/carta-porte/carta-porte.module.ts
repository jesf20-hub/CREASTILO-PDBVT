import { Module } from '@nestjs/common';
import { CartaPorteController } from './carta-porte.controller';
import { CartaPorteService } from './carta-porte.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [CartaPorteController],
  providers: [CartaPorteService],
  exports: [CartaPorteService],
})
export class CartaPorteModule {}
