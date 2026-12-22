import { IsArray, IsIn, IsNumber, IsOptional, IsString, Min, ValidateNested } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class RetiroDto {
  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  corteId: number;

  @ApiProperty()
  @IsNumber()
  @Min(0.01)
  @Type(() => Number)
  monto: number;

  @ApiPropertyOptional({ description: 'Motivo del catálogo (tipo RETIRO)' })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  motivoId?: number;

  @ApiPropertyOptional({ description: 'Nota o motivo en texto libre' })
  @IsOptional()
  @IsString()
  motivo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  pinSupervisor?: string;
}

export class DevolucionItemDto {
  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  productoId: number;

  @ApiProperty()
  @IsNumber()
  @Min(0.001)
  @Type(() => Number)
  cantidad: number;

  @ApiPropertyOptional({ description: 'REVENDIBLE (default) o MERMA: regresa y se da de baja (ADR-015)' })
  @IsOptional()
  @IsIn(['REVENDIBLE', 'MERMA'])
  condicion?: 'REVENDIBLE' | 'MERMA';

  @ApiPropertyOptional({ description: 'Motivo de merma (tipo MERMA), obligatorio con condicion MERMA' })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  motivoMermaId?: number;
}

export class DevolucionPosDto {
  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  ventaId: number;

  @ApiProperty({ type: [DevolucionItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DevolucionItemDto)
  items: DevolucionItemDto[];

  @ApiPropertyOptional({ description: 'Motivo del catálogo (tipo DEVOLUCION)' })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  motivoId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  motivo?: string;
}
