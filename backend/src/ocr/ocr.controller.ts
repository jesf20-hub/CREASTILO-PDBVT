import { Controller, Post, UseGuards, UseInterceptors, UploadedFile } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { OcrService } from './ocr.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('OCR')
@UseGuards(JwtAuthGuard)
@Controller('ocr')
export class OcrController {
  constructor(private readonly service: OcrService) {}

  @Post('invoice')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: 'Procesar factura XML/PDF de proveedor' })
  async procesar(@UploadedFile() file: Express.Multer.File, @CurrentUser('id') userId: number) {
    return this.service.procesarFactura(file, userId);
  }
}
