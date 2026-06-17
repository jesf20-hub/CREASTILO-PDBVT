import { IsString, IsNumber, IsOptional, IsArray, ValidateNested, IsBoolean } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CartaPorteUbicacionDto {
  @ApiProperty({ enum: ['Origen', 'Destino'] })
  @IsString()
  tipoUbicacion: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rfcremite?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  nombreRemite?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  calle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  colonia?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  municipio?: string;

  @ApiProperty()
  @IsString()
  estado: string;

  @ApiProperty()
  @IsString()
  cp: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fechaHoraSalida?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fechaHoraLlegada?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  distanciaRecorrida?: number;
}

export class CartaPorteMercanciaDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  productoId?: number;

  @ApiProperty()
  @IsString()
  descripcion: string;

  @ApiProperty()
  @IsNumber()
  cantidad: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  unidad?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  pesoKg?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  valorMercancia?: number;
}

export class CartaPorteVehiculoDto {
  @ApiProperty()
  @IsString()
  placa: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rfcTransportista?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  nombreTransportista?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rfcConductor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  nombreConductor?: string;
}

export class CreateCartaPorteDto {
  @ApiProperty()
  @IsNumber()
  cfdiId: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  version?: string;

  @ApiProperty({ type: [CartaPorteUbicacionDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CartaPorteUbicacionDto)
  ubicaciones: CartaPorteUbicacionDto[];

  @ApiProperty({ type: [CartaPorteMercanciaDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CartaPorteMercanciaDto)
  mercancias: CartaPorteMercanciaDto[];

  @ApiPropertyOptional({ type: CartaPorteVehiculoDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CartaPorteVehiculoDto)
  vehiculo?: CartaPorteVehiculoDto;
}
