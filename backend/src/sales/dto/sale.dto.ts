import { IsNumber, IsString, IsOptional, IsArray, ValidateNested, IsEnum, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class SaleItemDto {
  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  productoId: number;

  @ApiProperty()
  @IsNumber()
  @Min(0.001)
  @Type(() => Number)
  cantidad: number;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  precioUnitario: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  descuento?: number;
}

export class SalePaymentDto {
  @ApiProperty({ enum: ['EFECTIVO', 'TARJETA', 'TARJETA_CREDITO', 'TARJETA_DEBITO', 'TRANSFERENCIA'] })
  @IsString()
  metodoPago: string;

  @ApiProperty()
  @IsNumber()
  @Min(0.01)
  @Type(() => Number)
  monto: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  referencia?: string;
}

export class CreateSaleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  clienteId?: number;

  @ApiProperty({ enum: ['CONTADO', 'CREDITO'] })
  @IsString()
  tipoVenta: string;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  sucursalId: number;

  @ApiProperty({ type: [SaleItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaleItemDto)
  items: SaleItemDto[];

  @ApiProperty({ type: [SalePaymentDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SalePaymentDto)
  pagos: SalePaymentDto[];

  @ApiPropertyOptional({ description: "PIN de supervisor, si la venta lo pide (margen o crédito)" })
  @IsOptional()
  @IsString()
  pinSupervisor?: string;
}

export class CancelSaleDto {
  @ApiPropertyOptional({ description: "Motivo del catálogo (tipo CANCELACION)" })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  motivoId?: number;

  @ApiPropertyOptional({ description: "Texto libre; obligatorio si no hay motivoId" })
  @IsOptional()
  @IsString()
  motivoCancelacion?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  pinSupervisor?: string;
}
