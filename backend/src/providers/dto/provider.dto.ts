import { IsString, IsOptional, IsNumber, IsEmail } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class CreateProviderDto {
  @ApiProperty()
  @IsString()
  codigo: string;

  @ApiProperty()
  @IsString()
  rfc: string;

  @ApiProperty()
  @IsString()
  razonSocial: string;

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
  ciudad?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  estado?: string;

  @ApiPropertyOptional({ default: 30 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  diasCredito?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  limiteCredito?: number;
}

export class UpdateProviderDto {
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
}
