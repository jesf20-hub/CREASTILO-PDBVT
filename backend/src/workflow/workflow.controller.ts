import { Controller, Get, Post, Param, Query, Body, ParseIntPipe } from '@nestjs/common';
import { WorkflowService } from './workflow.service';

@Controller('workflow')
export class WorkflowController {
  constructor(private readonly workflowService: WorkflowService) {}

  @Get()
  async getWorkflows() {
    return this.workflowService.getWorkflows();
  }

  @Get('instances')
  async getInstances(@Query('page') page = 1, @Query('limit') limit = 20) {
    const skip = (Number(page) - 1) * Number(limit);
    return this.workflowService.getInstances(skip, Number(limit));
  }

  @Get('instances/:id')
  async getInstance(@Param('id', ParseIntPipe) id: number) {
    return this.workflowService.getInstanceById(id);
  }

  @Post('execute/:instanciaId')
  async execute(
    @Param('instanciaId', ParseIntPipe) instanciaId: number,
    @Body('accion') accion?: string,
  ) {
    return this.workflowService.executeStep(instanciaId, accion);
  }

  @Post('instances')
  async createInstance(
    @Body('workflowId') workflowId: number,
    @Body('entidadTipo') entidadTipo: string,
    @Body('entidadId') entidadId: number,
  ) {
    return this.workflowService.createInstance(workflowId, entidadTipo, entidadId);
  }

  @Post('cancel/:instanciaId')
  async cancelInstance(@Param('instanciaId', ParseIntPipe) instanciaId: number) {
    return this.workflowService.cancelInstance(instanciaId);
  }
}
