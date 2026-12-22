import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { NominaService } from './nomina.service';
import { AjustarLineaDto, ConstruirNominaDto, EmpleadoDto, MarcarAsistenciaDto, PagarNominaDto, ParametrosDto, TarifaIsrDto } from './nomina.dto';

type Tenant = number | null;

/** Personal y nómina (Fase 3, ADR-013). */
@ApiTags('Nómina')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('nomina')
export class NominaController {
  constructor(private readonly service: NominaService) {}

  @Get('parametros')
  @Permissions('nomina.read')
  @ApiOperation({ summary: 'UMA, salario mínimo, primas y tarifa del ISR' })
  parametros() {
    return this.service.parametros();
  }

  @Put('parametros')
  @Permissions('nomina.update')
  @Audit('NOMINA', 'PARAMETROS', 'WARN')
  guardarParametros(@Body() dto: ParametrosDto) {
    return this.service.guardarParametros(dto.valores);
  }

  @Put('tarifa-isr')
  @Permissions('nomina.update')
  @Audit('NOMINA', 'TARIFA_ISR', 'WARN')
  guardarTarifa(@Body() dto: TarifaIsrDto) {
    return this.service.guardarTarifa(dto);
  }

  @Get('empleados')
  @Permissions('nomina.read')
  empleados(@Query() query: { activo?: string; search?: string }, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.empleados(query, tenantId);
  }

  @Post('empleados')
  @Permissions('nomina.create')
  @Audit('EMPLEADO', 'CREAR')
  crearEmpleado(@Body() dto: EmpleadoDto, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.crearEmpleado(dto, tenantId);
  }

  @Put('empleados/:id')
  @Permissions('nomina.update')
  @Audit('EMPLEADO', 'EDITAR')
  actualizarEmpleado(@Param('id', ParseIntPipe) id: number, @Body() dto: EmpleadoDto, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.actualizarEmpleado(id, dto, tenantId);
  }

  @Get('asistencia')
  @Permissions('nomina.read')
  asistencia(@Query('fecha') fecha: string, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.asistencia(fecha, tenantId);
  }

  @Put('asistencia')
  @Permissions('nomina.update')
  @Audit('ASISTENCIA', 'MARCAR')
  marcarAsistencia(@Body() dto: MarcarAsistenciaDto, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.marcarAsistencia(dto, tenantId);
  }

  @Get()
  @Permissions('nomina.read')
  nominas(@Query() query: { estatus?: string }, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.nominas(query, tenantId);
  }

  @Get(':id')
  @Permissions('nomina.read')
  nomina(@Param('id', ParseIntPipe) id: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.nomina(id, tenantId);
  }

  @Post()
  @Permissions('nomina.create')
  @Audit('NOMINA', 'CALCULAR')
  @ApiOperation({ summary: 'Calcular el borrador de la nómina del periodo' })
  construir(@Body() dto: ConstruirNominaDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.construir(dto, userId, tenantId);
  }

  @Put(':id/lineas/:lineaId')
  @Permissions('nomina.update')
  @Audit('NOMINA', 'AJUSTAR')
  ajustarLinea(
    @Param('id', ParseIntPipe) id: number, @Param('lineaId', ParseIntPipe) lineaId: number, @Body() dto: AjustarLineaDto,
    @CurrentUser('tenantId') tenantId: Tenant,
  ) {
    return this.service.ajustarLinea(id, lineaId, dto, tenantId);
  }

  @Post(':id/pagar')
  @Permissions('nomina.update')
  @Audit('NOMINA', 'PAGAR', 'WARN')
  pagar(@Param('id', ParseIntPipe) id: number, @Body() dto: PagarNominaDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.pagar(id, dto, userId, tenantId);
  }

  @Post(':id/cancelar')
  @Permissions('nomina.delete')
  @Audit('NOMINA', 'CANCELAR', 'WARN')
  cancelar(@Param('id', ParseIntPipe) id: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.cancelar(id, tenantId);
  }
}
