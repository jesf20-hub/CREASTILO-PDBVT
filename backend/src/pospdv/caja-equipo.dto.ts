import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, MaxLength } from 'class-validator';
import { DIGITOS_PLU, MODOS_ETIQUETA } from './etiqueta-bascula';

export class ConfigEquipoDto {
  @IsOptional() @IsIn(MODOS_ETIQUETA) etiquetaBasculaModo?: string;
  @IsOptional() @Type(() => Number) @IsIn(DIGITOS_PLU) etiquetaBasculaPlu?: number;
  @IsOptional() @IsBoolean() abrirCajonEfectivo?: boolean;
}

export class AbrirCajonDto {
  @IsOptional() @IsString() @MaxLength(12) pinSupervisor?: string;
  @IsOptional() @IsString() @MaxLength(200) motivo?: string;
  @IsOptional() @Type(() => Number) @IsInt() sucursalId?: number;
}
