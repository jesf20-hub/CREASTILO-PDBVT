import { Module } from '@nestjs/common';
import { CfdiController } from './cfdi.controller';
import { CfdiService } from './cfdi.service';
import { FacturapiService } from './facturapi.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [CfdiController],
  providers: [CfdiService, FacturapiService],
  exports: [CfdiService],
})
export class CfdiModule {}
