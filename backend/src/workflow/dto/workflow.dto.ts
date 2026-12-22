import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsInt, IsOptional, IsArray, ValidateNested, MinLength } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateWorkflowPasoDto {
  @ApiProperty()
  @IsInt()
  orden: number;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  nombre: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  tipoAccion: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  config?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsInt()
  aprobadorId?: number;
}

export class CreateWorkflowDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  nombre: string;

  @ApiProperty()
  @IsString()
  descripcion: string;

  @ApiProperty({ type: [CreateWorkflowPasoDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateWorkflowPasoDto)
  pasos: CreateWorkflowPasoDto[];
}
