import { IsString, IsEmail, MinLength, IsOptional, IsArray, IsInt } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateUserDto {
  @ApiProperty({ example: 'jperez' })
  @IsString()
  @MinLength(3)
  username: string;

  @ApiProperty({ example: 'jperez@empresa.com' })
  @IsEmail()
  email: string;

  @ApiProperty()
  @IsString()
  @MinLength(6)
  password: string;

  @ApiProperty({ example: 'Juan' })
  @IsString()
  nombre: string;

  @ApiProperty({ example: 'Pérez García' })
  @IsString()
  apellidos: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  telefono?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  sucursalId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  almacenId?: number;

  @ApiPropertyOptional({ description: 'Tenant al que pertenece el usuario — sin asignar, ve todas las sucursales (comportamiento previo a multi-tenant)' })
  @IsOptional()
  @IsInt()
  tenantId?: number;

  @ApiPropertyOptional({ example: [1, 2] })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  roleIds?: number[];
}

export class UpdateUserDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  nombre?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  apellidos?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  telefono?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  sucursalId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  almacenId?: number;

  @ApiPropertyOptional({ description: 'Tenant al que pertenece el usuario — null lo deja sin restricción' })
  @IsOptional()
  @IsInt()
  tenantId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  estatus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  roleIds?: number[];
}
