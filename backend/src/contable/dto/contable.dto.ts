import { IsString, IsNumber, IsOptional, IsArray, ValidateNested, IsEnum, IsBoolean, Min, Max, IsInt, IsIn, Matches, MaxLength } from 'class-validator';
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

  @ApiPropertyOptional({ description: 'Código agrupador del SAT (Anexo 24)' })
  @IsOptional()
  @Matches(/^$|^[0-9]{3}(\.[0-9]{2})?$/, { message: 'El código agrupador va como 101 o 101.01' })
  codigoSat?: string;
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

  @ApiPropertyOptional({ description: 'Ignorado: el periodo sale de la fecha (ADR-013)' })
  @IsOptional()
  @IsNumber()
  periodoId?: number;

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

// ───────────── Fase 3 (ADR-013) ─────────────

export class UpdateCuentaDto {
  @ApiPropertyOptional() @IsOptional() @IsString() nombre?: string;
  @ApiPropertyOptional({ description: 'Código agrupador del SAT (Anexo 24)' })
  @IsOptional() @IsString() @Matches(/^$|^[0-9]{3}(\.[0-9]{2})?$/, { message: 'El código agrupador va como 101 o 101.01' })
  codigoSat?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() saldoInicial?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() activo?: boolean;
}

export class RangoFechasDto {
  @ApiProperty({ example: '2026-12-01' }) @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Fecha AAAA-MM-DD' }) desde: string;
  @ApiProperty({ example: '2026-12-31' }) @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Fecha AAAA-MM-DD' }) hasta: string;
}

export class AsignarRolDto {
  @ApiProperty() @IsInt() cuentaId: number;
}

export class AnularPolizaDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) motivo?: string;
}

export class ExportarSatDto {
  @ApiProperty() @Type(() => Number) @IsInt() @Min(2000) @Max(2100) anio: number;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) @Max(12) mes: number;
  @ApiPropertyOptional({ enum: ['N', 'C'] }) @IsOptional() @IsIn(['N', 'C']) tipoEnvio?: 'N' | 'C';
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) fechaModBal?: string;
  @ApiPropertyOptional({ enum: ['AF', 'FC', 'DE', 'CO'] }) @IsOptional() @IsIn(['AF', 'FC', 'DE', 'CO']) solicitud?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) numero?: string;
}

export class CierreEjercicioDto {
  @ApiProperty() @IsInt() @Min(2000) @Max(2100) anio: number;
}
