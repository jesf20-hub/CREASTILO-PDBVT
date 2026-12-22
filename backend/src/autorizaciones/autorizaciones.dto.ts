import { IsOptional, IsString, Matches } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class MiPinDto {
  @ApiProperty({ description: 'Contraseña actual, para confirmar que eres tú' })
  @IsString()
  password: string;

  @ApiPropertyOptional({ description: '4 a 6 números; vacío para quitar el PIN' })
  @IsOptional()
  @Matches(/^(\d{4,6})?$/, { message: 'El PIN debe ser de 4 a 6 números' })
  pin?: string;
}

export class AsignarPinDto {
  @ApiPropertyOptional({ description: '4 a 6 números; vacío para quitar el PIN' })
  @IsOptional()
  @Matches(/^(\d{4,6})?$/, { message: 'El PIN debe ser de 4 a 6 números' })
  pin?: string;
}
