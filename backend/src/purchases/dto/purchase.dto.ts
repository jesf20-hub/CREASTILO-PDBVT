import { IsNumber, IsString, IsOptional, IsArray, ArrayMinSize, ValidateNested, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class PurchaseOrderItemDto {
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
  costoUnitario: number;

  @ApiPropertyOptional({ default: 16.00 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  iva?: number;
}

export class CreatePurchaseOrderDto {
  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  proveedorId: number;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  almacenDestinoId: number;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  sucursalId: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  solicitudId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Date)
  fechaEstimadaEntrega?: Date;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  condicionPago?: string;

  @ApiProperty({ type: [PurchaseOrderItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderItemDto)
  items: PurchaseOrderItemDto[];
}

export class ReceiveItemDto {
  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  productoId: number;

  @ApiProperty()
  @IsNumber()
  @Min(0.001)
  @Type(() => Number)
  cantidadRecibida: number;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  cantidadAceptada: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  cantidadRechazada?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  loteNumero?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Date)
  loteFechaCaducidad?: Date;

  @ApiProperty({ description: 'Sin IVA; 0 = bonificación' })
  @IsNumber()
  @Min(0, { message: 'El costo no puede ser negativo' })
  @Type(() => Number)
  costoUnitario: number;
}

export class ReceivePurchaseDto {
  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  ordenCompraId: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  facturaProveedor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Date)
  facturaFecha?: Date;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  facturaMonto?: number;

  @ApiProperty({ type: [ReceiveItemDto], description: 'Sólo lo que llegó: un renglón con 0 no se manda' })
  @IsArray()
  @ArrayMinSize(1, { message: 'Captura al menos una cantidad a recibir' })
  @ValidateNested({ each: true })
  @Type(() => ReceiveItemDto)
  items: ReceiveItemDto[];
}
