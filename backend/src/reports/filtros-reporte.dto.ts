import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';

/** Reportes de la pantalla Reportes que aceptan filtro avanzado (ADR-014). */
export const REPORTES = [
  'top-products', 'sales', 'inventory', 'purchases', 'client-profitability', 'inventory-rotation', 'sales-by-category',
] as const;

/** Mismos operadores que el motor del frontend (utils/condiciones.ts). */
export const OPERADORES = ['contiene', 'no_contiene', 'empieza', 'no_empieza', 'igual', 'distinto', 'en', 'no_en', 'mayor', 'menor', 'entre'] as const;

export class CondicionDto {
  @IsString() @MaxLength(40) f: string;
  @IsIn(OPERADORES) op: string;
  /** Texto, número, fecha AAAA-MM-DD o lista de textos (operadores en / no_en). */
  @IsOptional() v?: unknown;
  /** Segundo valor de "entre". */
  @IsOptional() v2?: unknown;
}

export class FiltrosDto {
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => CondicionDto)
  condiciones: CondicionDto[];

  @IsIn(['todas', 'alguna']) coincidir: 'todas' | 'alguna';
}

export class GuardarFiltroDto {
  @IsIn(REPORTES) reporte: string;
  @IsString() @MinLength(1) @MaxLength(60) nombre: string;
  @ValidateNested() @Type(() => FiltrosDto) filtros: FiltrosDto;
}
