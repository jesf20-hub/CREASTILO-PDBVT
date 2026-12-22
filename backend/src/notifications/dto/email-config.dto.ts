import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsInt, IsBoolean, MinLength } from 'class-validator';

export class UpdateEmailConfigDto {
  @ApiProperty({ example: 'smtp.gmail.com' })
  @IsString()
  @MinLength(3)
  host: string;

  @ApiPropertyOptional({ default: 587 })
  @IsOptional()
  @IsInt()
  port?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  secure?: boolean;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  user: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  pass: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  from?: string;
}

export class SendTestEmailDto {
  @ApiPropertyOptional({ description: 'Si se omite, usa ADMIN_EMAIL o el email de la empresa' })
  @IsOptional()
  @IsString()
  to?: string;
}
