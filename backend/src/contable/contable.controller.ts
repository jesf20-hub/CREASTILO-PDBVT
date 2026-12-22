import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, ParseIntPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ContableService } from './contable.service';
import { PolizasAutoService } from './polizas-auto.service';
import { ContabilidadSatService } from './contabilidad-sat.service';
import {
  AnularPolizaDto, AsignarRolDto, CierreEjercicioDto, CreateCuentaDto, CreatePeriodoDto, CreatePolizaDto,
  ExportarSatDto, RangoFechasDto, UpdateCuentaDto,
} from './dto/contable.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';

/**
 * Contabilidad. Antes usaba los permisos de inventario; desde la Fase 3 (ADR-013) tiene
 * los suyos: contable.read / create / update / delete.
 */
@ApiTags('Contabilidad')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('contable')
export class ContableController {
  constructor(
    private readonly service: ContableService,
    private readonly auto: PolizasAutoService,
    private readonly sat: ContabilidadSatService,
  ) {}

  @Get('cuentas')
  @Permissions('contable.read')
  @ApiOperation({ summary: 'Catalogo de cuentas contables' })
  getCuentas(@Query() query: { tipo?: string; search?: string; todas?: string }) {
    return this.service.getCuentas(query);
  }

  @Get('cuentas/tree')
  @Permissions('contable.read')
  @ApiOperation({ summary: 'Catalogo de cuentas en arbol' })
  getCuentasTree() {
    return this.service.getCuentasTree();
  }

  @Get('cuentas/:id')
  @Permissions('contable.read')
  @ApiOperation({ summary: 'Obtener cuenta contable' })
  getCuenta(@Param('id', ParseIntPipe) id: number) {
    return this.service.getCuenta(id);
  }

  @Post('cuentas')
  @Permissions('contable.create')
  @Audit('CUENTA_CONTABLE', 'CREAR')
  @ApiOperation({ summary: 'Crear cuenta contable' })
  createCuenta(@Body() dto: CreateCuentaDto) {
    return this.service.createCuenta(dto);
  }

  @Put('cuentas/:id')
  @Permissions('contable.update')
  @Audit('CUENTA_CONTABLE', 'EDITAR')
  @ApiOperation({ summary: 'Editar nombre, código SAT, saldo de apertura o baja de la cuenta' })
  updateCuenta(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCuentaDto) {
    return this.service.updateCuenta(id, dto);
  }

  @Delete('cuentas/:id')
  @Permissions('contable.delete')
  @Audit('CUENTA_CONTABLE', 'BORRAR', 'WARN')
  @ApiOperation({ summary: 'Borrar la cuenta (o darla de baja si ya tiene movimientos)' })
  deleteCuenta(@Param('id', ParseIntPipe) id: number) {
    return this.service.deleteCuenta(id);
  }

  @Get('roles')
  @Permissions('contable.read')
  @ApiOperation({ summary: 'Cuentas automáticas: qué cuenta usa cada papel en las pólizas automáticas' })
  getRoles() {
    return this.service.getRoles();
  }

  @Put('roles/:rol')
  @Permissions('contable.update')
  @Audit('CUENTA_CONTABLE', 'ASIGNAR_ROL')
  @ApiOperation({ summary: 'Asignar la cuenta de un papel' })
  asignarRol(@Param('rol') rol: string, @Body() dto: AsignarRolDto) {
    return this.service.asignarRol(rol, dto.cuentaId);
  }

  @Get('periodos')
  @Permissions('contable.read')
  @ApiOperation({ summary: 'Periodos contables' })
  getPeriodos() {
    return this.service.getPeriodos();
  }

  @Post('periodos')
  @Permissions('contable.create')
  @ApiOperation({ summary: 'Crear periodo contable' })
  createPeriodo(@Body() dto: CreatePeriodoDto) {
    return this.service.createPeriodo(dto);
  }

  @Post('periodos/:id/cerrar')
  @Permissions('contable.update')
  @Audit('PERIODO_CONTABLE', 'CERRAR', 'WARN')
  @ApiOperation({ summary: 'Cerrar periodo contable' })
  closePeriodo(@Param('id', ParseIntPipe) id: number) {
    return this.service.closePeriodo(id);
  }

  @Get('tipos-poliza')
  @Permissions('contable.read')
  @ApiOperation({ summary: 'Tipos de poliza' })
  getTiposPoliza() {
    return this.service.getTiposPoliza();
  }

  @Get('polizas')
  @Permissions('contable.read')
  @ApiOperation({ summary: 'Listar polizas (origen=MANUAL, VENTA, NOMINA...)' })
  getPolizas(@Query() query: any) {
    return this.service.getPolizas(query);
  }

  @Get('polizas/:id')
  @Permissions('contable.read')
  @ApiOperation({ summary: 'Obtener poliza' })
  getPoliza(@Param('id', ParseIntPipe) id: number) {
    return this.service.getPoliza(id);
  }

  @Post('polizas')
  @Permissions('contable.create')
  @Audit('POLIZA', 'CREAR')
  @ApiOperation({ summary: 'Crear poliza contable' })
  createPoliza(@Body() dto: CreatePolizaDto, @CurrentUser('id') userId: number) {
    return this.service.createPoliza(dto, userId);
  }

  @Post('polizas/:id/cancelar')
  @Permissions('contable.update')
  @Audit('POLIZA', 'ANULAR', 'WARN')
  @ApiOperation({ summary: 'Anular póliza (en un periodo cerrado se registra su reversa)' })
  cancelPoliza(@Param('id', ParseIntPipe) id: number, @Body() dto: AnularPolizaDto, @CurrentUser('id') userId: number) {
    return this.service.cancelPoliza(id, userId, dto?.motivo);
  }

  @Post('generar')
  @Permissions('contable.create')
  @Audit('POLIZA', 'GENERAR')
  @ApiOperation({ summary: 'Generar las pólizas automáticas de los documentos del rango' })
  generar(@Body() dto: RangoFechasDto, @CurrentUser('id') userId: number) {
    return this.auto.generar(dto.desde, dto.hasta, userId);
  }

  @Get('balanza/:periodoId')
  @Permissions('contable.read')
  @ApiOperation({ summary: 'Balanza de comprobacion del periodo' })
  getBalanza(@Param('periodoId', ParseIntPipe) periodoId: number) {
    return this.service.getBalanzaComprobacion(periodoId);
  }

  @Get('balanza-rango')
  @Permissions('contable.read')
  @ApiOperation({ summary: 'Balanza de comprobación de un rango de fechas' })
  async balanzaRango(@Query() dto: RangoFechasDto) {
    const cuentas = await this.sat.balanza(dto.desde, dto.hasta);
    return { cuentas, ...this.sat.totales(cuentas) };
  }

  @Get('sat/catalogo')
  @Permissions('contable.read')
  @ApiOperation({ summary: 'XML del catálogo de cuentas 1.3' })
  catalogoXml(@Query() dto: ExportarSatDto) {
    return this.sat.catalogoXml(dto.anio, dto.mes);
  }

  @Get('sat/balanza')
  @Permissions('contable.read')
  @ApiOperation({ summary: 'XML de la balanza de comprobación 1.3' })
  balanzaXml(@Query() dto: ExportarSatDto) {
    return this.sat.balanzaXml(dto.anio, dto.mes, dto.tipoEnvio ?? 'N', dto.fechaModBal);
  }

  @Get('sat/polizas')
  @Permissions('contable.read')
  @ApiOperation({ summary: 'XML de las pólizas del periodo 1.3 (a solicitud del SAT)' })
  polizasXml(@Query() dto: ExportarSatDto) {
    return this.sat.polizasXml(dto.anio, dto.mes, dto.solicitud ?? '', dto.numero);
  }

  @Get('polizas-csv')
  @Permissions('contable.read')
  @ApiOperation({ summary: 'Pólizas del rango en CSV para el contador' })
  polizasCsv(@Query() dto: RangoFechasDto) {
    return this.sat.polizasCsv(dto.desde, dto.hasta);
  }

  @Post('cierre-ejercicio')
  @Permissions('contable.update')
  @Audit('POLIZA', 'CIERRE_EJERCICIO', 'WARN')
  @ApiOperation({ summary: 'Póliza de cierre del ejercicio (resultados contra utilidad del ejercicio)' })
  cierre(@Body() dto: CierreEjercicioDto, @CurrentUser('id') userId: number) {
    return this.sat.cerrarEjercicio(dto.anio, userId);
  }
}
