import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Length, Matches,
  MaxLength, Min, ValidateNested,
} from 'class-validator';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
export const ESTATUS_ASISTENCIA = ['ASISTENCIA', 'RETARDO', 'FALTA', 'DESCANSO', 'VACACIONES', 'INCAPACIDAD'] as const;

export class EmpleadoDto {
  @ApiProperty() @IsString() @Length(1, 20) numero: string;
  @ApiProperty() @IsString() @Length(1, 150) nombre: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^$|^[A-ZÑ&]{4}[0-9]{6}[A-Z0-9]{3}$/, { message: 'RFC de persona física no válido' }) rfc?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^$|^[A-Z][AEIOUX][A-Z]{2}[0-9]{6}[HM][A-Z]{5}[0-9A-Z][0-9]$/, { message: 'CURP no válida' }) curp?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^$|^[0-9]{11}$/, { message: 'El NSS lleva 11 dígitos' }) nss?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) puesto?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() sucursalId?: number | null;
  @ApiProperty() @Matches(FECHA, { message: 'Fecha AAAA-MM-DD' }) fechaIngreso: string;
  @ApiPropertyOptional() @IsOptional() @Matches(FECHA, { message: 'Fecha AAAA-MM-DD' }) fechaBaja?: string | null;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) salarioDiario: number;
  @ApiProperty({ enum: ['SEMANAL', 'QUINCENAL'] }) @IsIn(['SEMANAL', 'QUINCENAL']) periodicidad: 'SEMANAL' | 'QUINCENAL';
  @ApiPropertyOptional() @IsOptional() @IsInt() usuarioId?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() activo?: boolean;
}

export class RegistroAsistenciaDto {
  @ApiProperty() @IsInt() empleadoId: number;
  @ApiProperty({ enum: ESTATUS_ASISTENCIA }) @IsIn(ESTATUS_ASISTENCIA as unknown as string[]) estatus: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) notas?: string;
}

export class MarcarAsistenciaDto {
  @ApiProperty() @Matches(FECHA, { message: 'Fecha AAAA-MM-DD' }) fecha: string;
  @ApiProperty({ type: [RegistroAsistenciaDto] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => RegistroAsistenciaDto)
  registros: RegistroAsistenciaDto[];
}

export class ConstruirNominaDto {
  @ApiProperty({ enum: ['SEMANAL', 'QUINCENAL'] }) @IsIn(['SEMANAL', 'QUINCENAL']) periodicidad: 'SEMANAL' | 'QUINCENAL';
  @ApiProperty() @Matches(FECHA, { message: 'Fecha AAAA-MM-DD' }) fechaInicio: string;
  @ApiProperty() @Matches(FECHA, { message: 'Fecha AAAA-MM-DD' }) fechaFin: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() sucursalId?: number | null;
}

export class AjustarLineaDto {
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) bono: number;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) otrasDeducciones: number;
}

export class PagarNominaDto {
  @ApiPropertyOptional() @IsOptional() @Matches(FECHA, { message: 'Fecha AAAA-MM-DD' }) fechaPago?: string;
  @ApiProperty({ enum: ['EFECTIVO', 'TRANSFERENCIA'] }) @IsIn(['EFECTIVO', 'TRANSFERENCIA']) metodoPago: 'EFECTIVO' | 'TRANSFERENCIA';
  @ApiPropertyOptional({ description: 'Cuenta de la que sale la transferencia: registra el retiro en Bancos' })
  @IsOptional() @IsInt() cuentaBancariaId?: number;
}

export class ParametrosDto {
  @ApiProperty({ description: 'clave → valor' }) @IsObject() valores: Record<string, number>;
}

export class RenglonIsrDto {
  @ApiProperty() @IsNumber() @Min(0) limiteInferior: number;
  @ApiProperty() @IsNumber() @Min(0) cuotaFija: number;
  @ApiProperty() @IsNumber() @Min(0) porcentaje: number;
}

export class TarifaIsrDto {
  @ApiProperty({ type: [RenglonIsrDto] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => RenglonIsrDto)
  renglones: RenglonIsrDto[];
}
