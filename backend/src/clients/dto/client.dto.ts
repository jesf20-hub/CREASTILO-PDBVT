import { IsString, IsOptional, IsNumber, IsEmail, IsInt } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class CreateClientDto {
  @ApiProperty()
  @IsString()
  codigo: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rfc?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  razonSocial?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  nombreComercial?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contactoNombre?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  contactoEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contactoTelefono?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  direccion?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  colonia?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  ciudad?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  estado?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  cp?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  diasCredito?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  limiteCredito?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  cfdiUso?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  regimenFiscal?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  ruta?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  diaVisita?: string;

  @ApiPropertyOptional({ description: 'Lista de precios (ADR-014); null = sin lista' })
  @IsOptional()
  @IsInt()
  listaPrecioId?: number | null;
}

export class UpdateClientDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rfc?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  razonSocial?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  nombreComercial?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contactoNombre?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  contactoEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contactoTelefono?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  direccion?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  diasCredito?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  limiteCredito?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  estatus?: string;
  @ApiPropertyOptional({ description: 'Lista de precios (ADR-014); null = sin lista' })
  @IsOptional()
  @IsInt()
  listaPrecioId?: number | null;
}
