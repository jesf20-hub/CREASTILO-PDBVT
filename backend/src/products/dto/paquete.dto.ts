import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, IsInt, IsNumber, IsOptional, Min, ValidateNested } from 'class-validator';

export class ComponentePaqueteDto {
  @IsInt() productoId: number;
  @IsNumber() @Min(0.0001) cantidad: number;
}

/** Paquete: qué lleva, desde/hasta cuándo se vende y cuántos por venta (Fase 4, ADR-014). */
export class GuardarPaqueteDto {
  @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => ComponentePaqueteDto)
  componentes: ComponentePaqueteDto[];

  @IsOptional() @IsDateString() desde?: string | null;
  @IsOptional() @IsDateString() hasta?: string | null;
  @IsOptional() @IsNumber() @Min(0.001) maxPorVenta?: number | null;
}
