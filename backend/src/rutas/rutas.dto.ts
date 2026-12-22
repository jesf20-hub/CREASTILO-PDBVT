import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { SalePaymentDto } from '../sales/dto/sale.dto';

export class FaltanteRutaDto {
  @Type(() => Number) @IsInt() productoId: number;
  @Type(() => Number) @IsNumber() @Min(0.001) cantidad: number;
}

/** Cierre de ruta. Sin faltantes regresa a la bodega todo lo que trae la camioneta. */
export class CerrarRutaDto {
  /** Lo que el sistema cree que trae la camioneta pero no regresó (ADR-015). */
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => FaltanteRutaDto) faltantes?: FaltanteRutaDto[];
  @IsOptional() @Type(() => Number) @IsInt() motivoFaltanteId?: number;
  @IsOptional() @IsString() @MaxLength(500) notas?: string;
}

export class PlanRutaDto {
  @IsOptional() @IsString() @MaxLength(150) nombre?: string;
  @IsDateString() fecha: string;
  @Type(() => Number) @IsInt() vehiculoAlmacenId: number;
  @Type(() => Number) @IsInt() origenAlmacenId: number;
  @IsOptional() @Type(() => Number) @IsInt() choferId?: number | null;
  @IsOptional() @IsString() notas?: string;
  /** Pedidos en el orden en que se visitan. */
  @IsArray() @ArrayMinSize(1) @Type(() => Number) @IsInt({ each: true }) pedidoIds: number[];
}

export class EntregaItemDto {
  @Type(() => Number) @IsInt() pedidoDetalleId: number;
  @Type(() => Number) @IsNumber() @Min(0) cantidad: number;
}

export class EntregarParadaDto {
  /** Sin items se entrega todo lo que va en la camioneta para esa parada. */
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => EntregaItemDto) items?: EntregaItemDto[];
  @IsIn(['CONTADO', 'CREDITO']) tipoVenta: 'CONTADO' | 'CREDITO';
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => SalePaymentDto) pagos?: SalePaymentDto[];
  @IsOptional() @IsString() @MaxLength(150) recibio?: string;
  @IsOptional() @IsString() notas?: string;
  @IsOptional() @IsString() pinSupervisor?: string;
}

export class NoEntregadoDto {
  @IsOptional() @Type(() => Number) @IsInt() motivoId?: number;
  @IsOptional() @IsString() motivo?: string;
}

export class CancelarRutaDto {
  @IsString() @MaxLength(500) motivo: string;
}
