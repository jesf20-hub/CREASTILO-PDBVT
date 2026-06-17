import { IsNumber, IsString, IsOptional, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class AbrirCorteDto {
  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  sucursalId: number;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  montoInicial: number;
}

export class CerrarCorteDto {
  @ApiProperty()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  montoReal: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  observaciones?: string;
}
