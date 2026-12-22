import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsIn, IsInt, IsNumber, IsObject, IsOptional,
  IsString, IsUUID, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { EntregarParadaDto, NoEntregadoDto } from '../rutas/rutas.dto';

export const TIPOS_OPERACION = ['PEDIDO', 'ENTREGA', 'NO_ENTREGA', 'VISITA'] as const;
export type TipoOperacion = (typeof TIPOS_OPERACION)[number];

/** Una operación hecha en el celular, quizá sin señal. */
export class OperacionMovilDto {
  @IsUUID() uuid: string;
  @IsIn(TIPOS_OPERACION as unknown as string[]) tipo: TipoOperacion;
  /** Cuándo se hizo en el teléfono. */
  @IsDateString() fecha: string;
  @IsObject() datos: Record<string, unknown>;
}

export class SincronizarDto {
  @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => OperacionMovilDto)
  operaciones: OperacionMovilDto[];
}

// ---- Lo que trae `datos` según el tipo ----

export class ItemPedidoMovilDto {
  @Type(() => Number) @IsInt() productoId: number;
  @Type(() => Number) @IsNumber() @Min(0.001) cantidad: number;
}

export class PedidoMovilDto {
  @Type(() => Number) @IsInt() clienteId: number;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => ItemPedidoMovilDto)
  items: ItemPedidoMovilDto[];
  @IsOptional() @IsDateString() fechaEntrega?: string;
  @IsOptional() @IsString() @MaxLength(500) observaciones?: string;
  @IsOptional() @Type(() => Number) @IsNumber() latitud?: number;
  @IsOptional() @Type(() => Number) @IsNumber() longitud?: number;
}

export class EntregaMovilDto extends EntregarParadaDto {
  @Type(() => Number) @IsInt() rutaId: number;
  @Type(() => Number) @IsInt() paradaId: number;
}

export class NoEntregaMovilDto extends NoEntregadoDto {
  @Type(() => Number) @IsInt() rutaId: number;
  @Type(() => Number) @IsInt() paradaId: number;
}

export class VisitaMovilDto {
  @Type(() => Number) @IsInt() clienteId: number;
  @Type(() => Number) @IsInt() motivoId: number;
  @IsOptional() @IsString() @MaxLength(500) notas?: string;
  @IsOptional() @Type(() => Number) @IsNumber() latitud?: number;
  @IsOptional() @Type(() => Number) @IsNumber() longitud?: number;
}
