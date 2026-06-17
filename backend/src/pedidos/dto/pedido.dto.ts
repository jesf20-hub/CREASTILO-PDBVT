import { IsNumber, IsString, IsOptional, IsArray, ValidateNested, IsDateString, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class PedidoDetalleDto {
  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  productoId: number;

  @ApiProperty()
  @IsNumber()
  @Min(0.001)
  @Type(() => Number)
  cantidad: number;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  precioUnitario: number;
}

export class CreatePedidoDto {
  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  clienteId: number;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  vendedorId: number;

  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  sucursalId: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  fechaEntrega?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  direccionEntrega?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  observaciones?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  latitud?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  longitud?: number;

  @ApiProperty({ type: [PedidoDetalleDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PedidoDetalleDto)
  detalles: PedidoDetalleDto[];
}

export class ConvertirPedidoDto {
  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  sucursalId: number;
}
