import { IsString, IsOptional, IsNumber, IsEmail, IsIn, Matches, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';

/** RFC: 3 letras (moral) o 4 (física), fecha AAMMDD y homoclave de 3. */
const RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/;

export class CreateProviderDto {
  @ApiProperty()
  @IsString()
  @MaxLength(20, { message: 'El código lleva hasta 20 caracteres' })
  codigo: string;

  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Matches(RFC, { message: 'El RFC no es válido: 12 caracteres (moral) o 13 (física), como ABC010101AB1' })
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
  ciudad?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  estado?: string;

  @ApiPropertyOptional({ enum: ['ACTIVO', 'INACTIVO', 'SUSPENDIDO'] })
  @IsOptional()
  @IsIn(['ACTIVO', 'INACTIVO', 'SUSPENDIDO'], { message: 'El estatus es ACTIVO, INACTIVO o SUSPENDIDO' })
  estatus?: string;
}
