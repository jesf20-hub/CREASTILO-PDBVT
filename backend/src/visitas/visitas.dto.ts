import { Type } from 'class-transformer';
import { IsArray, IsDateString, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

export class VisitaSinVentaDto {
  @Type(() => Number) @IsInt() clienteId: number;
  /** Por omisión, el usuario que registra. */
  @IsOptional() @Type(() => Number) @IsInt() vendedorId?: number;
  @IsOptional() @IsDateString() fecha?: string;
  @Type(() => Number) @IsInt() motivoId: number;
  @IsOptional() @IsString() notas?: string;
  @IsOptional() @Type(() => Number) @IsNumber() latitud?: number;
  @IsOptional() @Type(() => Number) @IsNumber() longitud?: number;
}

export class CarteraClienteDto {
  @IsOptional() @Type(() => Number) @IsInt() vendedorId?: number | null;
  /** Días ISO: 1 = lunes … 7 = domingo. */
  @IsOptional() @IsArray() @Type(() => Number) @IsInt({ each: true }) @Min(1, { each: true }) @Max(7, { each: true }) dias?: number[];
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) ordenVisita?: number | null;
}
