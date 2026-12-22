import { Controller, Get, Post, Put, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { TenantService } from './tenant.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Audit } from '../common/decorators/audit.decorator';

@ApiTags('Tenants - Multi-tenant')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('tenants')
export class TenantController {
  constructor(private readonly tenantService: TenantService) {}

  @Get()
  @Permissions('tenant.read')
  @ApiOperation({ summary: 'Listar todos los tenants' })
  async findAll() {
    return this.tenantService.findAll();
  }

  @Get(':id')
  @Permissions('tenant.read')
  @ApiOperation({ summary: 'Obtener tenant por ID' })
  async findOne(@Param('id') id: string) {
    return this.tenantService.findOne(+id);
  }

  @Post()
  @Permissions('tenant.create')
  @Audit('TENANT', 'CREAR')
  @ApiOperation({ summary: 'Crear nuevo tenant' })
  async create(@Body() data: { nombre: string; subdomain: string; config?: any }) {
    return this.tenantService.create(data);
  }

  @Put(':id')
  @Permissions('tenant.update')
  @Audit('TENANT', 'ACTUALIZAR')
  @ApiOperation({ summary: 'Actualizar tenant' })
  async update(@Param('id') id: string, @Body() data: any) {
    return this.tenantService.update(+id, data);
  }

  @Delete(':id')
  @Permissions('tenant.delete')
  @Audit('TENANT', 'ELIMINAR', 'WARNING')
  @ApiOperation({ summary: 'Eliminar tenant' })
  async remove(@Param('id') id: string) {
    return this.tenantService.remove(+id);
  }

  @Post(':id/sucursales')
  @Permissions('tenant.update')
  @Audit('TENANT', 'ASIGNAR_SUCURSAL')
  @ApiOperation({ summary: 'Asignar sucursal a tenant' })
  async addSucursal(@Param('id') id: string, @Body('sucursalId') sucursalId: number) {
    return this.tenantService.addSucursal(+id, sucursalId);
  }

  @Delete(':id/sucursales/:sucursalId')
  @Permissions('tenant.update')
  @Audit('TENANT', 'QUITAR_SUCURSAL')
  @ApiOperation({ summary: 'Quitar sucursal de tenant' })
  async removeSucursal(@Param('id') id: string, @Param('sucursalId') sucursalId: string) {
    return this.tenantService.removeSucursal(+id, +sucursalId);
  }
}
