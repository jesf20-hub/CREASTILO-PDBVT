import { Controller, Get, Post, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SolicitudesCompraService } from './solicitudes-compra.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Solicitudes de Compra')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('purchases/requisitions')
export class SolicitudesCompraController {
  constructor(private readonly service: SolicitudesCompraService) {}

  @Get()
  @Permissions('purchases.read')
  @ApiOperation({ summary: 'Listar solicitudes de compra' })
  async findAll(@Query() query: any) {
    return this.service.findAll(query);
  }

  @Get(':id')
  @Permissions('purchases.read')
  @ApiOperation({ summary: 'Obtener solicitud de compra' })
  async findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  @Permissions('purchases.create')
  @ApiOperation({ summary: 'Crear solicitud de compra' })
  async create(@Body() data: any, @CurrentUser('id') userId: number) {
    return this.service.create(data, userId);
  }

  @Post(':id/submit')
  @Permissions('purchases.create')
  @ApiOperation({ summary: 'Enviar solicitud a aprobación' })
  async submit(@Param('id') id: string) {
    return this.service.submit(+id);
  }

  @Post(':id/approve')
  @Permissions('purchases.approve')
  @ApiOperation({ summary: 'Aprobar solicitud de compra' })
  async approve(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.service.approve(+id, userId);
  }

  @Post(':id/reject')
  @Permissions('purchases.approve')
  @ApiOperation({ summary: 'Rechazar solicitud de compra' })
  async reject(@Param('id') id: string, @Body('motivo') motivo: string) {
    return this.service.reject(+id, motivo);
  }
}
