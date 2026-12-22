import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsInt, IsNumber, IsOptional, IsString, MaxLength, Min, ValidateNested } from 'class-validator';

export class TraspasoItemDto {
  @Type(() => Number) @IsInt() productoId: number;
  @Type(() => Number) @IsNumber() @Min(0.001) cantidad: number;
}

export class EnviarTraspasoDto {
  @Type(() => Number) @IsInt() almacenOrigenId: number;
  @Type(() => Number) @IsInt() almacenDestinoId: number;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => TraspasoItemDto) items: TraspasoItemDto[];
  @IsOptional() @Type(() => Number) @IsInt() motivoId?: number;
  @IsOptional() @IsString() notas?: string;
}

export class RecepcionItemDto {
  @Type(() => Number) @IsInt() detalleId: number;
  @Type(() => Number) @IsNumber() @Min(0) cantidad: number;
}

export class RecibirTraspasoDto {
  /** Lo que llegó por línea. Sin items se recibe todo lo enviado. */
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => RecepcionItemDto) items?: RecepcionItemDto[];
  @IsOptional() @IsString() notas?: string;
  /** Motivo de merma del faltante; sin él, "Faltante / robo" (ADR-015). */
  @IsOptional() @Type(() => Number) @IsInt() motivoFaltanteId?: number;
}

export class CancelarTraspasoDto {
  @IsString() @MaxLength(500) motivo: string;
}
