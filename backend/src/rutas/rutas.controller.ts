import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RutasService } from './rutas.service';
import { CancelarRutaDto, CerrarRutaDto, EntregarParadaDto, NoEntregadoDto, PlanRutaDto } from './rutas.dto';

type Tenant = number | null;

@ApiTags('Rutas de reparto')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('rutas')
export class RutasController {
  constructor(private readonly service: RutasService) {}

  @Get()
  @Permissions('rutas.read')
  findAll(@Query() query: any, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.findAll(query, tenantId);
  }

  @Get('vehiculos')
  @Permissions('rutas.read')
  @ApiOperation({ summary: 'Camionetas (almacenes tipo VEHICULO) y si están en una ruta abierta' })
  vehiculos(@CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.vehiculos(tenantId);
  }

  @Get('pedidos-disponibles')
  @Permissions('rutas.read')
  pedidosDisponibles(@Query('origenAlmacenId', ParseIntPipe) origen: number, @Query('exceptoRutaId') excepto?: string) {
    return this.service.pedidosDisponibles(origen, excepto ? Number(excepto) : undefined);
  }

  @Get(':id')
  @Permissions('rutas.read')
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.findOne(id, tenantId);
  }

  @Post()
  @Permissions('rutas.create')
  @Audit('RUTA', 'PLANEAR')
  plan(@Body() dto: PlanRutaDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.plan(dto, userId, tenantId);
  }

  @Put(':id')
  @Permissions('rutas.update')
  @Audit('RUTA', 'REPLANEAR')
  replan(@Param('id', ParseIntPipe) id: number, @Body() dto: PlanRutaDto, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.replan(id, dto, tenantId);
  }

  @Post(':id/cargar')
  @Permissions('rutas.update')
  @Audit('RUTA', 'CARGAR')
  cargar(@Param('id', ParseIntPipe) id: number, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.cargar(id, userId, tenantId);
  }

  @Post(':id/paradas/:paradaId/entregar')
  @Permissions('rutas.deliver')
  @Audit('RUTA', 'ENTREGAR')
  entregar(
    @Param('id', ParseIntPipe) id: number,
    @Param('paradaId', ParseIntPipe) paradaId: number,
    @Body() dto: EntregarParadaDto,
    @CurrentUser('id') userId: number,
    @CurrentUser('tenantId') tenantId: Tenant,
  ) {
    return this.service.entregar(id, paradaId, dto, userId, tenantId);
  }

  @Post(':id/paradas/:paradaId/no-entregado')
  @Permissions('rutas.deliver')
  @Audit('RUTA', 'NO_ENTREGADO')
  noEntregado(
    @Param('id', ParseIntPipe) id: number,
    @Param('paradaId', ParseIntPipe) paradaId: number,
    @Body() dto: NoEntregadoDto,
    @CurrentUser('tenantId') tenantId: Tenant,
  ) {
    return this.service.noEntregado(id, paradaId, dto, tenantId);
  }

  @Post(':id/cerrar')
  @Permissions('rutas.update')
  @Audit('RUTA', 'CERRAR')
  cerrar(@Param('id', ParseIntPipe) id: number, @Body() dto: CerrarRutaDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.cerrar(id, userId, tenantId, dto);
  }

  @Post(':id/cancelar')
  @Permissions('rutas.delete')
  @Audit('RUTA', 'CANCELAR')
  cancelar(@Param('id', ParseIntPipe) id: number, @Body() dto: CancelarRutaDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.cancelar(id, dto, userId, tenantId);
  }
}
