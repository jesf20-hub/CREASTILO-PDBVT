import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsInt, IsNumber, IsOptional, IsString, MaxLength, Min, ValidateNested,
} from 'class-validator';

export class EntradaTransformacionDto {
  @IsInt() productoId: number;
  @IsNumber() @Min(0.0001) cantidad: number;
}

export class SalidaTransformacionDto extends EntradaTransformacionDto {
  /** Parte del costo que se lleva (cualquier escala: se normaliza). Sin ella, por cantidad. */
  @IsOptional() @IsNumber() @Min(0) participacion?: number | null;
  @IsOptional() @IsDateString() fechaCaducidad?: string | null;
}

export class CrearTransformacionDto {
  @IsInt() almacenId: number;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => EntradaTransformacionDto)
  entradas: EntradaTransformacionDto[];

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => SalidaTransformacionDto)
  salidas: SalidaTransformacionDto[];

  @IsOptional() @IsString() @MaxLength(500) notas?: string;
}

export class CancelarTransformacionDto {
  @IsString() @MaxLength(500) motivo: string;
}
