import { Controller, Get, Post, Put, Body, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { WarehousesService } from './warehouses.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';

@ApiTags('Almacenes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('warehouses')
export class WarehousesController {
  constructor(private readonly warehousesService: WarehousesService) {}

  @Get()
  @Permissions('warehouses.read')
  @ApiOperation({ summary: 'Listar almacenes' })
  async findAll() {
    return this.warehousesService.findAll();
  }

  @Post()
  @Permissions('warehouses.create')
  @ApiOperation({ summary: 'Crear almacén' })
  async create(@Body() data: { codigo: string; nombre: string; tipo?: string; sucursalId: number; direccion?: string; responsableId?: number }) {
    return this.warehousesService.create(data);
  }

  @Put(':id')
  @Permissions('warehouses.update')
  @ApiOperation({ summary: 'Actualizar almacén' })
  async update(@Param('id') id: string, @Body() data: { codigo?: string; nombre?: string; tipo?: string; sucursalId?: number; direccion?: string; responsableId?: number; activo?: boolean }) {
    return this.warehousesService.update(+id, data);
  }

  @Get(':id')
  @Permissions('warehouses.read')
  @ApiOperation({ summary: 'Obtener almacén' })
  async findOne(@Param('id') id: string) {
    return this.warehousesService.findOne(+id);
  }
}
