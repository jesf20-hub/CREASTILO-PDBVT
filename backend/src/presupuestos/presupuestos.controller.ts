import { Controller, Get, Post, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PresupuestosService } from './presupuestos.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';

@ApiTags('Presupuestos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('presupuestos')
export class PresupuestosController {
  constructor(private readonly service: PresupuestosService) {}

  @Get('centros-costo')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Catalogo de centros de costo' })
  async getCentrosCosto() {
    return this.service.getCentrosCosto();
  }

  @Post('centros-costo')
  @Permissions('inventory.create')
  @ApiOperation({ summary: 'Crear centro de costo' })
  async createCentroCosto(@Body() data: any) {
    return this.service.createCentroCosto(data);
  }

  @Get()
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Listar presupuestos' })
  async getPresupuestos(@Query('ejercicio') ejercicio?: string) {
    return this.service.getPresupuestos(ejercicio ? +ejercicio : undefined);
  }

  @Get(':id')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Obtener presupuesto' })
  async getPresupuesto(@Param('id') id: string) {
    return this.service.getPresupuesto(+id);
  }

  @Post()
  @Permissions('inventory.create')
  @ApiOperation({ summary: 'Crear presupuesto' })
  async createPresupuesto(@Body() data: any) {
    return this.service.createPresupuesto(data);
  }

  @Get(':id/comparar')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Comparar presupuesto vs real' })
  async comparar(@Param('id') id: string) {
    return this.service.compararPresupuesto(+id);
  }
}
