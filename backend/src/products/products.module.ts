import { Module } from '@nestjs/common';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { BarcodeService } from './barcode.service';
import { PriceService } from './price.service';

@Module({
  controllers: [ProductsController],
  providers: [ProductsService, BarcodeService, PriceService],
  exports: [ProductsService, BarcodeService, PriceService],
})
export class ProductsModule {}
