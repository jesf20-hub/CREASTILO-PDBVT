import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, Min, ValidateBy, ValidateIf } from 'class-validator';

const MAXIMO = 9_999_999;

// El ValidationPipe global convierte tipos ("" sería 0 y "false" sería true): aquí se valida
// lo que llegó, para que nada vacío o mal escrito se guarde.
const SinConvertir = () => Transform(({ obj, key }) => obj[key]);

// No `maxDecimalPlaces`: truena (500) con la notación exponencial de números como 1e-7
const HastaCuatroDecimales = (message: string) =>
  ValidateBy(
    {
      name: 'hastaCuatroDecimales',
      validator: { validate: (v) => typeof v !== 'number' || !Number.isFinite(v) || Number(v.toFixed(4)) === v },
    },
    { message },
  );

/** Número de 0 a 9,999,999 con hasta 4 decimales. */
function Cantidad(campo: string): PropertyDecorator {
  const decoradores = [
    SinConvertir(),
    IsNumber({}, { message: `${campo} debe ser un número con hasta 4 decimales` }),
    HastaCuatroDecimales(`${campo} debe ser un número con hasta 4 decimales`),
    Min(0, { message: `${campo} no puede ser negativo` }),
    Max(MAXIMO, { message: `${campo} no puede ser mayor que 9,999,999` }),
  ];
  return (target, key) => decoradores.forEach((decorar) => decorar(target, key));
}

export class FiltroResurtidoDto {
  @ApiProperty() @IsInt() @Min(1) almacenId: number;

  @ApiPropertyOptional() @IsOptional() @IsString() search?: string;

  @ApiPropertyOptional({ enum: ['sin-proveedor', 'sin-reorden'] })
  @IsOptional() @IsIn(['sin-proveedor', 'sin-reorden'])
  filtro?: 'sin-proveedor' | 'sin-reorden';

  @ApiPropertyOptional({ default: 1 }) @IsOptional() @IsInt() @Min(1) page?: number;

  @ApiPropertyOptional({ default: 20, maximum: 100 }) @IsOptional() @IsInt() @Min(1) @Max(100) limit?: number;
}

/** Sólo se cambia lo que se envía. */
export class GuardarProveedorDto {
  @ApiPropertyOptional({ description: 'Último costo de este proveedor; 0 = sin costo propio' })
  @ValidateIf((_, valor) => valor !== undefined)
  @Cantidad('El costo')
  costo?: number;

  @ApiPropertyOptional({ description: 'Puede haber varios preferidos; se le pide al más barato de ellos' })
  @ValidateIf((_, valor) => valor !== undefined)
  @SinConvertir()
  @IsBoolean({ message: '«Preferido» debe ser verdadero o falso' })
  preferido?: boolean;
}

export class GuardarMinimosDto {
  @ApiProperty({ description: '«Pedir cuando baje a»; 0 = no se resurte' })
  @Cantidad('«Pedir cuando baje a»')
  puntoReorden: number;

  @ApiProperty({
    description: '«Llenar hasta»; 0 = sin tope: se llena hasta el doble del punto de reorden. Si no es 0, no puede ser menor que él; si es igual, sólo se pide lo necesario para rebasarlo.',
  })
  @Cantidad('«Llenar hasta»')
  existenciaMaxima: number;
}
