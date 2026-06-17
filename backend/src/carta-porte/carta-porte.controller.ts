import { Controller, Get, Post, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CartaPorteService } from './carta-porte.service';
import { CreateCartaPorteDto } from './dto/carta-porte.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';

@ApiTags('Carta Porte')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('carta-porte')
export class CartaPorteController {
  constructor(private readonly service: CartaPorteService) {}

  @Get()
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Listar Cartas Porte' })
  async findAll(@Query() query: any) {
    return this.service.findAll(query.page, query.limit);
  }

  @Get('cfdi/:cfdiId')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Obtener Carta Porte por CFDI' })
  async findByCfdi(@Param('cfdiId') cfdiId: string) {
    return this.service.findByCfdi(+cfdiId);
  }

  @Post()
  @Permissions('inventory.create')
  @ApiOperation({ summary: 'Crear Carta Porte' })
  async create(@Body() dto: CreateCartaPorteDto) {
    return this.service.create(dto);
  }
}
