import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { LOTE_SUBIDA, TABLAS_SUBIDA, TablaSubida } from './tablas';

export class BajarDto {
  @ApiPropertyOptional({ description: 'Cursor por tabla: { t: updatedAt ISO, id }' })
  @IsOptional()
  @Transform(({ obj }) => obj.cursores)
  @IsObject()
  cursores?: Record<string, { t: string | null; id: number } | null>;

  @ApiPropertyOptional({ description: 'Primera sincronización: también manda lotes y existencias de la tienda' })
  @IsOptional()
  @IsBoolean()
  inicial?: boolean;
}

export class SubirDto {
  @ApiProperty({ enum: TABLAS_SUBIDA })
  @IsIn(TABLAS_SUBIDA as unknown as string[])
  tabla: TablaSubida;

  @ApiProperty({ type: [Object] })
  // Tal cual llegan: la conversión implícita del ValidationPipe volvería cada fila un [].
  @Transform(({ obj }) => obj.filas)
  @IsArray()
  @ArrayMaxSize(LOTE_SUBIDA)
  filas: unknown[];
}

export class LatidoDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  pendientes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  error?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  version?: string | null;
}
