import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsObject, Min } from 'class-validator';

// Lo que recibe la API de los agentes (ADR-017).

export class RevisarDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  almacenId: number;
}

export class ActivoDto {
  @ApiProperty()
  // El valor tal como llegó: la conversión implícita volvería `true` el texto "false"
  @Transform(({ obj }) => obj.activo)
  @IsBoolean()
  activo: boolean;
}

export class ParametrosDto {
  /** Sólo las claves que cambian; cuáles valen depende del departamento y las revisa el servicio. */
  @ApiProperty({ type: Object })
  @IsObject()
  parametros: Record<string, unknown>;
}
