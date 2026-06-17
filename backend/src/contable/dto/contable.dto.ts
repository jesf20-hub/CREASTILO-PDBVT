import { IsString, IsNumber, IsOptional, IsArray, ValidateNested, IsEnum, IsBoolean, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateCuentaDto {
  @ApiProperty()
  @IsString()
  codigo: string;

  @ApiProperty()
  @IsString()
  nombre: string;

  @ApiProperty({ enum: ['ACTIVO', 'PASIVO', 'CAPITAL', 'INGRESO', 'COSTO', 'GASTO', 'CUENTA_PUENTE'] })
  @IsString()
  tipo: string;

  @ApiProperty({ enum: ['DEUDORA', 'ACREEDORA'] })
  @IsString()
  naturaleza: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(1)
  nivel?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  cuentaPadreId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  esDetalle?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  saldoInicial?: number;
}

export class CreatePeriodoDto {
  @ApiProperty()
  @IsNumber()
  ejercicio: number;

  @ApiProperty()
  @IsNumber()
  @Min(1)
  mes: number;

  @ApiProperty()
  @IsString()
  nombre: string;

  @ApiProperty()
  @IsString()
  fechaInicio: string;

  @ApiProperty()
  @IsString()
  fechaFin: string;
}

export class MovimientoPolizaDto {
  @ApiProperty()
  @IsNumber()
  cuentaId: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  descripcion?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  debe?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  haber?: number;
}

export class CreatePolizaDto {
  @ApiProperty()
  @IsString()
  fecha: string;

  @ApiProperty()
  @IsString()
  concepto: string;

  @ApiProperty()
  @IsNumber()
  tipoPolizaId: number;

  @ApiProperty()
  @IsNumber()
  periodoId: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  sucursalId?: number;

  @ApiProperty({ type: [MovimientoPolizaDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MovimientoPolizaDto)
  movimientos: MovimientoPolizaDto[];
}

export class ClosePeriodoDto {
  @ApiProperty()
  @IsString()
  motivo: string;
}
