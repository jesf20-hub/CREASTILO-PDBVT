import { Controller, Get, Post, Put, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CotizacionesService } from './cotizaciones.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Cotizaciones')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('cotizaciones')
export class CotizacionesController {
  constructor(private readonly service: CotizacionesService) {}

  @Get()
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Listar cotizaciones' })
  async findAll(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) {
    return this.service.findAll(query, tenantId);
  }

  @Get(':id')
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Obtener cotización' })
  async findOne(@Param('id') id: string, @CurrentUser('tenantId') tenantId: number | null) {
    return this.service.findOne(+id, tenantId);
  }

  @Post()
  @Permissions('sales.create')
  @ApiOperation({ summary: 'Crear cotización' })
  async create(@Body() dto: any, @CurrentUser('id') userId: number) {
    return this.service.create(dto, userId);
  }

  @Put(':id')
  @Permissions('sales.update')
  @ApiOperation({ summary: 'Actualizar cotización' })
  async update(@Param('id') id: string, @Body() dto: any) {
    return this.service.update(+id, dto);
  }

  @Post(':id/convertir')
  @Permissions('sales.create')
  @ApiOperation({ summary: 'Convertir cotización a venta' })
  async convertir(@Param('id') id: string, @Body('sucursalId') sucursalId: number, @CurrentUser('id') userId: number) {
    return this.service.convertirAOrden(+id, sucursalId, userId);
  }
}
