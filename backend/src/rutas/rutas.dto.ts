import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { SalePaymentDto } from '../sales/dto/sale.dto';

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
