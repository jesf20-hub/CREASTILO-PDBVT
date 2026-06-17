import { Module } from '@nestjs/common';
import { PurchasesController } from './purchases.controller';
import { PurchasesService } from './purchases.service';
import { AutoPoService } from './auto-po.service';

@Module({
  controllers: [PurchasesController],
  providers: [PurchasesService, AutoPoService],
  exports: [PurchasesService, AutoPoService],
})
export class PurchasesModule {}
