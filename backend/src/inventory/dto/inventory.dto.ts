import { IsNumber, IsString, IsOptional, IsEnum, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class AdjustInventoryDto {
  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  productoId: number;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  almacenId: number;

  @ApiProperty()
  @IsNumber()
  @Min(0.001)
  @Type(() => Number)
  cantidad: number;

  @ApiProperty({ enum: ['AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO', 'MERMA'] })
  @IsString()
  tipoMovimiento: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  observaciones?: string;

  @ApiPropertyOptional({ description: 'Lote que se ajusta. Sin él, el faltante sale por PEPS y el sobrante entra sin lote' })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  loteId?: number;
}

export class TransferInventoryDto {
  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  productoId: number;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  almacenOrigenId: number;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  almacenDestinoId: number;

  @ApiProperty()
  @IsNumber()
  @Min(0.001)
  @Type(() => Number)
  cantidad: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  observaciones?: string;
}

export class InventoryFilterDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  almacenId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  filtro?: string;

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

export class MovementFilterDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  productoId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  almacenId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tipoMovimiento?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Date)
  fechaInicio?: Date;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Date)
  fechaFin?: Date;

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
