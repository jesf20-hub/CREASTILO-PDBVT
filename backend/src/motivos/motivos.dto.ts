import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const TIPOS_MOTIVO = ['CANCELACION', 'DEVOLUCION', 'RETIRO', 'AJUSTE', 'MERMA', 'TRASPASO', 'VISITA', 'NO_ENTREGA'] as const;

export class CreateMotivoDto {
  @ApiProperty({ enum: TIPOS_MOTIVO })
  @IsIn(TIPOS_MOTIVO as unknown as string[])
  tipo: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  descripcion: string;

  /** Solo para mermas: si la causa se podía evitar. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  evitable?: boolean;
}

export class UpdateMotivoDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  descripcion?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  activo?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  evitable?: boolean;
}
