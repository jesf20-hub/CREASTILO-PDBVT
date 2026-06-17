import { IsString, IsOptional, IsNumber, IsBoolean, Min, Max } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class CreateProductDto {
  @ApiProperty({ example: 'PROD-001' })
  @IsString()
  codigoInterno: string;

  @ApiPropertyOptional({ example: '7501234567890' })
  @IsOptional()
  @IsString()
  codigoBarras?: string;

  @ApiProperty({ example: 'Arroz Blanco 1kg' })
  @IsString()
  descripcionCorta: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  descripcionLarga?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  marcaId?: number;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  categoriaId: number;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  unidadMedidaId: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  iva?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  ieps?: number;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  precioCompra: number;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  precioMenudeo: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  precioMayoreo?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  precioDistribuidor?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  cantidadMinimaMayoreo?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  cantidadMinimaDistribuidor?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  aplicaLote?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  aplicaCaducidad?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  fraccion?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  fraccionUnidadId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  fraccionCantidad?: number;
}

export class UpdateProductDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  codigoBarras?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  descripcionCorta?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  descripcionLarga?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  marcaId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  categoriaId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  precioCompra?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  precioMenudeo?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  precioMayoreo?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  precioDistribuidor?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  estatus?: string;
}

export class ProductFilterDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  categoriaId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  marcaId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  estatus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  page?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  limit?: number;
}
