import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { TraspasosService } from './traspasos.service';
import { CancelarTraspasoDto, EnviarTraspasoDto, RecibirTraspasoDto } from './traspasos.dto';

type Tenant = number | null;

@ApiTags('Traspasos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('traspasos')
export class TraspasosController {
  constructor(private readonly service: TraspasosService) {}

  @Get()
  @Permissions('inventory.read')
  findAll(@Query() query: any, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.findAll(query, tenantId);
  }

  @Get(':id')
  @Permissions('inventory.read')
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.findOne(id, tenantId);
  }

  @Post()
  @Permissions('inventory.transfer')
  @Audit('TRASPASO', 'ENVIAR')
  enviar(@Body() dto: EnviarTraspasoDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.enviar(dto, userId, tenantId);
  }

  @Post(':id/recibir')
  @Permissions('inventory.transfer')
  @Audit('TRASPASO', 'RECIBIR')
  recibir(@Param('id', ParseIntPipe) id: number, @Body() dto: RecibirTraspasoDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.recibir(id, dto, userId, tenantId);
  }

  @Post(':id/cancelar')
  @Permissions('inventory.transfer')
  @Audit('TRASPASO', 'CANCELAR')
  cancelar(@Param('id', ParseIntPipe) id: number, @Body() dto: CancelarTraspasoDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.cancelar(id, dto, userId, tenantId);
  }
}
