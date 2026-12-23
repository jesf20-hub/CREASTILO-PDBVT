import { Module } from '@nestjs/common';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { BarcodeService } from './barcode.service';
import { PriceService } from './price.service';
import { PaqueteService } from './paquete.service';
import { ResurtidoService } from './resurtido.service';

@Module({
  controllers: [ProductsController],
  providers: [ProductsService, BarcodeService, PriceService, PaqueteService, ResurtidoService],
  exports: [ProductsService, BarcodeService, PriceService],
})
export class ProductsModule {}
