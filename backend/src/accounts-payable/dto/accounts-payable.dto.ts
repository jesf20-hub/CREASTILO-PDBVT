import { IsNumber, IsString, IsOptional, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class RegisterPaymentCxpDto {
  @ApiProperty()
  @IsNumber()
  @Type(() => Number)
  cuentaId: number;

  @ApiProperty()
  @IsNumber()
  @Min(0.01)
  @Type(() => Number)
  monto: number;

  @ApiProperty({ enum: ['EFECTIVO', 'TARJETA', 'TARJETA_CREDITO', 'TARJETA_DEBITO', 'TRANSFERENCIA'] })
  @IsString()
  metodoPago: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  referencia?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  observaciones?: string;
}
