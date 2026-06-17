import { Controller, Get, Post, Put, Body, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SucursalesService } from './sucursales.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';

@ApiTags('Sucursales')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('sucursales')
export class SucursalesController {
  constructor(private readonly service: SucursalesService) {}

  @Get()
  @Permissions('configuracion.read')
  @ApiOperation({ summary: 'Listar sucursales' })
  async findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  @Permissions('configuracion.read')
  @ApiOperation({ summary: 'Obtener sucursal' })
  async findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  @Permissions('configuracion.update')
  @ApiOperation({ summary: 'Crear sucursal' })
  async create(@Body() data: { codigo: string; nombre: string; direccion?: string; ciudad?: string; estado?: string; cp?: string; telefono?: string; email?: string; responsable?: string }) {
    return this.service.create(data);
  }

  @Put(':id')
  @Permissions('configuracion.update')
  @ApiOperation({ summary: 'Actualizar sucursal' })
  async update(@Param('id') id: string, @Body() data: { codigo?: string; nombre?: string; direccion?: string; ciudad?: string; estado?: string; cp?: string; telefono?: string; email?: string; responsable?: string; activo?: boolean }) {
    return this.service.update(+id, data);
  }
}
