import { Controller, Get, Post, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DevolucionesService } from './devoluciones.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Devoluciones')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('devoluciones')
export class DevolucionesController {
  constructor(private readonly service: DevolucionesService) {}

  @Get()
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Listar devoluciones' })
  async findAll(@Query() query: any) {
    return this.service.findAll(query);
  }

  @Get(':id')
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Obtener devolución' })
  async findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  @Permissions('sales.create')
  @ApiOperation({ summary: 'Registrar devolución' })
  async create(@Body() dto: any, @CurrentUser('id') userId: number) {
    return this.service.create(dto, userId);
  }
}
