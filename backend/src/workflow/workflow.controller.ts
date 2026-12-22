import { Controller, Get, Post, Put, Param, Query, Body, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { WorkflowService } from './workflow.service';
import { CreateWorkflowDto } from './dto/workflow.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Audit } from '../common/decorators/audit.decorator';

// Antes sin ningún guard: cualquiera, sin autenticarse, podía crear/ejecutar/cancelar
// instancias de workflow (incluido el flujo de aprobación de compras).
@ApiTags('Workflow (BPM)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('workflow')
export class WorkflowController {
  constructor(private readonly workflowService: WorkflowService) {}

  @Get()
  @Permissions('workflow.read')
  @ApiOperation({ summary: 'Listar workflows activos' })
  async getWorkflows() {
    return this.workflowService.getWorkflows();
  }

  @Post()
  @Permissions('workflow.create')
  @Audit('WORKFLOW', 'CREAR')
  @ApiOperation({ summary: 'Crear un workflow nuevo (definición + pasos)' })
  async createWorkflow(@Body() dto: CreateWorkflowDto) {
    return this.workflowService.createWorkflow(dto);
  }

  @Put(':id/activo')
  @Permissions('workflow.update')
  @Audit('WORKFLOW', 'CAMBIAR_ESTATUS')
  @ApiOperation({ summary: 'Activar o desactivar un workflow' })
  async setActivo(@Param('id', ParseIntPipe) id: number, @Body('activo') activo: boolean) {
    return this.workflowService.setWorkflowActivo(id, activo);
  }

  @Get('instances')
  @Permissions('workflow.read')
  @ApiOperation({ summary: 'Listar instancias de workflow' })
  async getInstances(@Query('page') page = 1, @Query('limit') limit = 20) {
    const skip = (Number(page) - 1) * Number(limit);
    return this.workflowService.getInstances(skip, Number(limit));
  }

  @Get('instances/:id')
  @Permissions('workflow.read')
  @ApiOperation({ summary: 'Detalle de una instancia de workflow' })
  async getInstance(@Param('id', ParseIntPipe) id: number) {
    return this.workflowService.getInstanceById(id);
  }

  @Post('execute/:instanciaId')
  @Permissions('workflow.update')
  @Audit('WORKFLOW', 'EJECUTAR_PASO')
  @ApiOperation({ summary: 'Avanzar una instancia al siguiente paso' })
  async execute(
    @Param('instanciaId', ParseIntPipe) instanciaId: number,
    @Body('accion') accion?: string,
  ) {
    return this.workflowService.executeStep(instanciaId, accion);
  }

  @Post('instances')
  @Permissions('workflow.create')
  @Audit('WORKFLOW', 'CREAR_INSTANCIA')
  @ApiOperation({ summary: 'Iniciar una instancia de workflow para una entidad' })
  async createInstance(
    @Body('workflowId') workflowId: number,
    @Body('entidadTipo') entidadTipo: string,
    @Body('entidadId') entidadId: number,
  ) {
    return this.workflowService.createInstance(workflowId, entidadTipo, entidadId);
  }

  @Post('cancel/:instanciaId')
  @Permissions('workflow.update')
  @Audit('WORKFLOW', 'CANCELAR_INSTANCIA', 'WARNING')
  @ApiOperation({ summary: 'Cancelar una instancia de workflow' })
  async cancelInstance(@Param('instanciaId', ParseIntPipe) instanciaId: number) {
    return this.workflowService.cancelInstance(instanciaId);
  }
}
