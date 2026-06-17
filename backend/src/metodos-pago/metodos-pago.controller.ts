import { Controller, Get, Post, Put, Body, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { MetodosPagoService } from './metodos-pago.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';

@ApiTags('Métodos de Pago')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('metodos-pago')
export class MetodosPagoController {
  constructor(private readonly service: MetodosPagoService) {}

  @Get()
  @Permissions('configuracion.read')
  @ApiOperation({ summary: 'Listar métodos de pago' })
  async findAll() {
    return this.service.findAll();
  }

  @Post()
  @Permissions('configuracion.update')
  @ApiOperation({ summary: 'Crear método de pago' })
  async create(@Body() data: { codigo: string; nombre: string; requiereReferencia?: boolean }) {
    return this.service.create(data);
  }

  @Put(':id')
  @Permissions('configuracion.update')
  @ApiOperation({ summary: 'Actualizar método de pago' })
  async update(@Param('id') id: string, @Body() data: { codigo?: string; nombre?: string; requiereReferencia?: boolean; activo?: boolean }) {
    return this.service.update(+id, data);
  }
}
