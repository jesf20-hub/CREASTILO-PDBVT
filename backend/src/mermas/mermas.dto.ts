import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateMermaDto {
  @Type(() => Number) @IsInt() productoId: number;
  @Type(() => Number) @IsInt() almacenId: number;
  @Type(() => Number) @IsNumber() @Min(0.001) cantidad: number;
  @Type(() => Number) @IsInt() motivoId: number;
  @IsOptional() @IsString() notas?: string;
}

/** Baja de un lote completo; sin motivo se usa Caducado (vencido) o Podrido (ADR-015). */
export class BajaLoteDto {
  @IsOptional() @Type(() => Number) @IsInt() motivoId?: number;
  @IsOptional() @IsString() @MaxLength(500) notas?: string;
}

export class CancelarMermaDto {
  @IsString() @MaxLength(500) motivo: string;
}
