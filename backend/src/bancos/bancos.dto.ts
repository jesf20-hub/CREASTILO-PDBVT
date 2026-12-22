import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsPositive, IsString,
  Length, Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
export const ORIGENES_BANCO = ['VENTA_PAGO', 'ABONO_CXC', 'PAGO_CXP', 'NOMINA'] as const;

export class CuentaBancariaDto {
  @ApiProperty() @IsString() @Length(1, 100) nombre: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) banco?: string;
  @ApiPropertyOptional({ description: 'Sólo los últimos 4 dígitos' })
  @IsOptional() @Matches(/^$|^[0-9]{4}$/, { message: 'Captura sólo los últimos 4 dígitos' }) ultimos4?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) saldoInicial?: number;
  @ApiProperty({ example: '2026-12-01' }) @Matches(FECHA, { message: 'Fecha AAAA-MM-DD' }) fechaInicial: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() cuentaContableId?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() sucursalId?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() activa?: boolean;
}

export class MovimientoManualDto {
  @ApiProperty() @IsInt() cuentaBancariaId: number;
  @ApiProperty() @Matches(FECHA, { message: 'Fecha AAAA-MM-DD' }) fecha: string;
  @ApiProperty({ enum: ['DEPOSITO', 'RETIRO'] }) @IsIn(['DEPOSITO', 'RETIRO']) tipo: 'DEPOSITO' | 'RETIRO';
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @IsPositive() monto: number;
  @ApiProperty() @IsString() @Length(1, 255) descripcion: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) referencia?: string;
  @ApiProperty({ description: 'Contra qué cuenta va la póliza (comisiones, intereses...)' }) @IsInt() cuentaContableId: number;
}

export class OrigenDto {
  @ApiProperty({ enum: ORIGENES_BANCO }) @IsIn(ORIGENES_BANCO as unknown as string[]) origenTipo: (typeof ORIGENES_BANCO)[number];
  @ApiProperty() @IsInt() origenId: number;
}

export class RegistrarPendientesDto {
  @ApiProperty() @IsInt() cuentaBancariaId: number;
  @ApiProperty({ type: [OrigenDto] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => OrigenDto)
  items: OrigenDto[];
  @ApiPropertyOptional({ description: 'Juntar todo en un solo movimiento (ej. el depósito del día de la terminal)' })
  @IsOptional() @IsBoolean() agrupar?: boolean;
  @ApiPropertyOptional({ description: 'Fecha del movimiento agrupado; por defecto la más reciente' })
  @IsOptional() @Matches(FECHA) fecha?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) descripcion?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) referencia?: string;
}

export class ImportarEstadoDto {
  @ApiProperty({ description: 'Contenido del CSV del estado de cuenta' }) @IsString() @Length(1, 2_000_000) csv: string;
}

export class ConciliarAutoDto {
  @ApiPropertyOptional({ default: 3 }) @IsOptional() @IsInt() @Min(0) @Max(15) dias?: number;
}

export class ConciliarDto {
  @ApiProperty() @IsInt() movimientoId: number;
}

export class MovimientoDesdeLineaDto {
  @ApiProperty() @IsInt() cuentaContableId: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) descripcion?: string;
}
