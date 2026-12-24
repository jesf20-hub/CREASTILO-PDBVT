import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Audit } from '../common/decorators/audit.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { ActivoDto, ParametrosDto, RevisarDto } from './agentes.dto';
import { AgentesService } from './agentes.service';

@ApiTags('Agentes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('agentes')
export class AgentesController {
  constructor(private readonly agentes: AgentesService) {}

  @Get('mapa')
  @Permissions('agentes.read')
  @ApiOperation({ summary: 'Mapa de los agentes por departamento' })
  mapa(@CurrentUser('tenantId') tenantId: number | null) {
    return this.agentes.mapa(tenantId);
  }

  @Get('por-autorizar')
  @Permissions('agentes.read')
  @ApiOperation({ summary: 'Órdenes de los agentes pendientes de autorizar' })
  porAutorizar(@CurrentUser('tenantId') tenantId: number | null) {
    return this.agentes.porAutorizar(tenantId);
  }

  @Get('departamentos/:clave')
  @Permissions('agentes.read')
  @ApiOperation({ summary: 'Tareas y bitácora de un departamento' })
  detalle(@Param('clave') clave: string, @CurrentUser('tenantId') tenantId: number | null) {
    return this.agentes.detalle(clave, tenantId);
  }

  @Post('revisar')
  @Permissions('agentes.update')
  @Audit('AGENTES', 'REVISAR')
  @ApiOperation({ summary: 'Revisar ahora el resurtido de un almacén' })
  revisar(@Body() dto: RevisarDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: number | null) {
    return this.agentes.revisar(dto.almacenId, userId, tenantId);
  }

  @Post('pausar-todos')
  @Permissions('agentes.update')
  @Audit('AGENTES', 'PAUSAR_TODOS', 'WARNING')
  @ApiOperation({ summary: 'Pausar todos los agentes' })
  pausarTodos(@CurrentUser('tenantId') tenantId: number | null) {
    return this.agentes.pausarTodos(tenantId);
  }

  @Post('departamentos/:clave/estado')
  @Permissions('agentes.update')
  @Audit('AGENTES', 'ESTADO')
  @ApiOperation({ summary: 'Encender o pausar un agente' })
  estado(@Param('clave') clave: string, @Body() dto: ActivoDto, @CurrentUser('tenantId') tenantId: number | null) {
    return this.agentes.estado(clave, dto.activo, tenantId);
  }

  @Put('departamentos/:clave/parametros')
  @Permissions('agentes.update')
  @Audit('AGENTES', 'PARAMETROS')
  @ApiOperation({ summary: 'Cambiar los parámetros de un agente' })
  parametros(@Param('clave') clave: string, @Body() dto: ParametrosDto, @CurrentUser('tenantId') tenantId: number | null) {
    return this.agentes.parametros(clave, dto.parametros, tenantId);
  }

  @Post('tareas/:id/reintentar')
  @Permissions('agentes.update')
  @Audit('AGENTES', 'REINTENTAR')
  @ApiOperation({ summary: 'Reintentar una tarea en error' })
  reintentar(@Param('id', ParseIntPipe) id: number, @CurrentUser('tenantId') tenantId: number | null) {
    return this.agentes.reintentar(id, tenantId);
  }
}
