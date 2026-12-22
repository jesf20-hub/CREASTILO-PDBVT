import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { BancosService } from './bancos.service';
import {
  ConciliarAutoDto, ConciliarDto, CuentaBancariaDto, ImportarEstadoDto, MovimientoDesdeLineaDto, MovimientoManualDto, RegistrarPendientesDto,
} from './bancos.dto';

type Tenant = number | null;

/** Bancos y conciliación (Fase 3, ADR-013). */
@ApiTags('Bancos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('bancos')
export class BancosController {
  constructor(private readonly service: BancosService) {}

  @Get('cuentas')
  @Permissions('bancos.read')
  @ApiOperation({ summary: 'Cuentas bancarias con su saldo en libros' })
  cuentas(@CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.cuentas(tenantId);
  }

  @Post('cuentas')
  @Permissions('bancos.create')
  @Audit('CUENTA_BANCARIA', 'CREAR')
  crearCuenta(@Body() dto: CuentaBancariaDto, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.crearCuenta(dto, tenantId);
  }

  @Put('cuentas/:id')
  @Permissions('bancos.update')
  @Audit('CUENTA_BANCARIA', 'EDITAR')
  actualizarCuenta(@Param('id', ParseIntPipe) id: number, @Body() dto: CuentaBancariaDto, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.actualizarCuenta(id, dto, tenantId);
  }

  @Get('cuentas/:id/movimientos')
  @Permissions('bancos.read')
  @ApiOperation({ summary: 'Libro de la cuenta con saldo corrido' })
  movimientos(@Param('id', ParseIntPipe) id: number, @Query() query: { desde?: string; hasta?: string; estatus?: string }, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.movimientos(id, query, tenantId);
  }

  @Post('movimientos')
  @Permissions('bancos.create')
  @Audit('MOVIMIENTO_BANCARIO', 'CREAR')
  @ApiOperation({ summary: 'Movimiento capturado a mano (comisiones, intereses...)' })
  movimientoManual(@Body() dto: MovimientoManualDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.movimientoManual(dto, userId, tenantId);
  }

  @Post('movimientos/:id/cancelar')
  @Permissions('bancos.delete')
  @Audit('MOVIMIENTO_BANCARIO', 'CANCELAR', 'WARN')
  cancelarMovimiento(@Param('id', ParseIntPipe) id: number, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.cancelarMovimiento(id, userId, tenantId);
  }

  @Get('pendientes')
  @Permissions('bancos.read')
  @ApiOperation({ summary: 'Cobros y pagos que no son efectivo y aún no están en un banco' })
  pendientes(@Query() query: { desde?: string; hasta?: string }, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.pendientes(query, tenantId);
  }

  @Post('pendientes/registrar')
  @Permissions('bancos.create')
  @Audit('MOVIMIENTO_BANCARIO', 'REGISTRAR_PENDIENTES')
  registrarPendientes(@Body() dto: RegistrarPendientesDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.registrarPendientes(dto, userId, tenantId);
  }

  @Post('cuentas/:id/estado-cuenta')
  @Permissions('bancos.update')
  @Audit('CUENTA_BANCARIA', 'IMPORTAR_ESTADO')
  @ApiOperation({ summary: 'Importar el estado de cuenta en CSV' })
  importarEstado(@Param('id', ParseIntPipe) id: number, @Body() dto: ImportarEstadoDto, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.importarEstado(id, dto, tenantId);
  }

  @Get('cuentas/:id/conciliacion')
  @Permissions('bancos.read')
  conciliacion(@Param('id', ParseIntPipe) id: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.conciliacion(id, tenantId);
  }

  @Post('cuentas/:id/conciliar-auto')
  @Permissions('bancos.update')
  @Audit('CUENTA_BANCARIA', 'CONCILIAR_AUTO')
  conciliarAuto(@Param('id', ParseIntPipe) id: number, @Body() dto: ConciliarAutoDto, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.conciliarAuto(id, dto.dias ?? 3, tenantId);
  }

  @Post('lineas/:id/conciliar')
  @Permissions('bancos.update')
  @Audit('CUENTA_BANCARIA', 'CONCILIAR')
  conciliar(@Param('id', ParseIntPipe) id: number, @Body() dto: ConciliarDto, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.conciliar(id, dto.movimientoId, tenantId);
  }

  @Post('lineas/:id/desconciliar')
  @Permissions('bancos.update')
  @Audit('CUENTA_BANCARIA', 'DESCONCILIAR')
  desconciliar(@Param('id', ParseIntPipe) id: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.desconciliar(id, tenantId);
  }

  @Post('lineas/:id/movimiento')
  @Permissions('bancos.create')
  @Audit('MOVIMIENTO_BANCARIO', 'DESDE_ESTADO')
  @ApiOperation({ summary: 'Crear el movimiento del libro desde la línea del banco (comisiones)' })
  movimientoDesdeLinea(@Param('id', ParseIntPipe) id: number, @Body() dto: MovimientoDesdeLineaDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.movimientoDesdeLinea(id, dto, userId, tenantId);
  }

  @Delete('lineas/:id')
  @Permissions('bancos.delete')
  @Audit('CUENTA_BANCARIA', 'BORRAR_LINEA', 'WARN')
  borrarLinea(@Param('id', ParseIntPipe) id: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.borrarLinea(id, tenantId);
  }
}
