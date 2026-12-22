import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsPositive, IsString,
  Length, MaxLength, Min, ValidateNested,
} from 'class-validator';

export const BASES_PRECIO = ['MENUDEO', 'MAYOREO', 'DISTRIBUIDOR'] as const;
export type BasePrecio = (typeof BASES_PRECIO)[number];

export class ListaPrecioDto {
  @ApiProperty() @IsString() @Length(1, 80) nombre: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) descripcion?: string;
  @ApiPropertyOptional({ enum: BASES_PRECIO, description: 'Precio del producto cuando la lista no trae renglón para él' })
  @IsOptional() @IsIn(BASES_PRECIO as unknown as string[]) base?: BasePrecio;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() activa?: boolean;
}

export class RenglonListaDto {
  @ApiProperty() @IsInt() productoId: number;
  @ApiPropertyOptional({ default: 1, description: 'A partir de cuántas unidades aplica' })
  @IsOptional() @IsNumber({ maxDecimalPlaces: 3 }) @IsPositive() cantidadMinima?: number;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) precio: number;
}

export class GuardarRenglonesDto {
  @ApiProperty({ type: [RenglonListaDto] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => RenglonListaDto)
  renglones: RenglonListaDto[];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) motivo?: string;
}

export class AsignarClientesDto {
  @ApiProperty({ type: [Number] }) @IsArray() @ArrayMaxSize(2000) @IsInt({ each: true }) clienteIds: number[];
}

export class ItemResolverDto {
  @ApiProperty() @IsInt() productoId: number;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @IsNumber() @IsPositive() cantidad?: number;
}

export class ResolverPreciosDto {
  @ApiPropertyOptional() @IsOptional() @IsInt() clienteId?: number | null;
  @ApiPropertyOptional({ enum: BASES_PRECIO, description: 'Precio base cuando el cliente no tiene lista (la caja usa MENUDEO)' })
  @IsOptional() @IsIn(BASES_PRECIO as unknown as string[]) basePorOmision?: BasePrecio;
  @ApiProperty({ type: [ItemResolverDto] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(300) @ValidateNested({ each: true }) @Type(() => ItemResolverDto)
  items: ItemResolverDto[];
}
