import { IsString, IsOptional, IsNumber, IsBoolean, Min, Max, Matches } from 'class-validator';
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
  @ApiPropertyOptional({ description: 'Margen mínimo (%); vacío usa el general' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(99)
  @Type(() => Number)
  margenMinimo?: number | null;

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

  @ApiPropertyOptional({ description: 'Se vende por peso: la caja pide la báscula' })
  @IsOptional()
  @IsBoolean()
  ventaPorPeso?: boolean;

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

  @ApiPropertyOptional({ description: 'Clave del catálogo SAT c_ClaveProdServ — 8 dígitos. Necesaria para CFDI/Carta Porte.', example: '50202306' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{8}$/, { message: 'claveProdServ debe ser de 8 dígitos (catálogo SAT c_ClaveProdServ)' })
  claveProdServ?: string;
}

export class UpdateProductDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  codigoBarras?: string;

  @ApiPropertyOptional({ description: 'Clave del catálogo SAT c_ClaveProdServ — 8 dígitos.' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{8}$/, { message: 'claveProdServ debe ser de 8 dígitos (catálogo SAT c_ClaveProdServ)' })
  claveProdServ?: string;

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
  @ApiPropertyOptional({ description: 'Margen mínimo (%); vacío usa el general' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(99)
  @Type(() => Number)
  margenMinimo?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  estatus?: string;
  // El formulario de productos edita también estos; antes la API los rechazaba
  // (forbidNonWhitelisted) y no se podía guardar ningún cambio. Ver ADR-011.
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  unidadMedidaId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  iva?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  ieps?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  cantidadMinimaMayoreo?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  aplicaLote?: boolean;

  @ApiPropertyOptional({ description: 'Se vende por peso: la caja pide la báscula' })
  @IsOptional()
  @IsBoolean()
  ventaPorPeso?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  aplicaCaducidad?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  fraccion?: boolean;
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
