import { Controller, Get, Post, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CrmService } from './crm.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('CRM')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('crm')
export class CrmController {
  constructor(private readonly service: CrmService) {}

  @Get('pipeline')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Pipeline de ventas por etapa' })
  async pipeline(@Query('vendedorId') vendedorId?: string) {
    return this.service.getPipeline(vendedorId ? +vendedorId : undefined);
  }

  @Get('oportunidades')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Listar oportunidades' })
  async getOportunidades(@Query() query: any) {
    return this.service.getOportunidades(query);
  }

  @Get('oportunidades/:id')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Obtener oportunidad con actividades' })
  async getOportunidad(@Param('id') id: string) {
    return this.service.getOportunidad(+id);
  }

  @Post('oportunidades')
  @Permissions('inventory.create')
  @ApiOperation({ summary: 'Crear oportunidad de negocio' })
  async createOportunidad(@Body() data: any) {
    return this.service.createOportunidad(data);
  }

  @Post('oportunidades/:id/mover')
  @Permissions('inventory.update')
  @ApiOperation({ summary: 'Mover oportunidad a otra etapa' })
  async moverEtapa(
    @Param('id') id: string,
    @Body() data: { etapa: string; motivoPerdida?: string },
  ) {
    return this.service.moverEtapa(+id, data.etapa, data.motivoPerdida);
  }

  @Get('actividades')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Listar actividades' })
  async getActividades(@Query() query: any) {
    return this.service.getActividades(query);
  }

  @Post('actividades')
  @Permissions('inventory.create')
  @ApiOperation({ summary: 'Registrar actividad' })
  async createActividad(@Body() data: any) {
    return this.service.createActividad(data);
  }

  @Get('recordatorios')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Recordatorios del usuario' })
  async getRecordatorios(@CurrentUser('id') userId: number) {
    return this.service.getRecordatorios(userId);
  }

  @Post('recordatorios')
  @Permissions('inventory.create')
  @ApiOperation({ summary: 'Crear recordatorio' })
  async createRecordatorio(@Body() data: any) {
    return this.service.createRecordatorio(data);
  }

  @Post('recordatorios/:id/completar')
  @Permissions('inventory.update')
  @ApiOperation({ summary: 'Completar recordatorio' })
  async completarRecordatorio(@Param('id') id: string) {
    return this.service.completarRecordatorio(+id);
  }

  @Get('dashboard')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Dashboard CRM' })
  async dashboard(@CurrentUser('id') userId: number, @Query('all') all?: string) {
    return this.service.crmDashboard(all ? undefined : userId);
  }
}
