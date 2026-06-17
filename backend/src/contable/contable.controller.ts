import { Controller, Get, Post, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ContableService } from './contable.service';
import { CreateCuentaDto, CreatePeriodoDto, CreatePolizaDto } from './dto/contable.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Contabilidad')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('contable')
export class ContableController {
  constructor(private readonly service: ContableService) {}

  @Get('cuentas')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Catalogo de cuentas contables' })
  async getCuentas(@Query('tipo') tipo?: string) {
    return this.service.getCuentas(tipo);
  }

  @Get('cuentas/tree')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Catalogo de cuentas en arbol' })
  async getCuentasTree() {
    return this.service.getCuentasTree();
  }

  @Get('cuentas/:id')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Obtener cuenta contable' })
  async getCuenta(@Param('id') id: string) {
    return this.service.getCuenta(+id);
  }

  @Post('cuentas')
  @Permissions('inventory.create')
  @ApiOperation({ summary: 'Crear cuenta contable' })
  async createCuenta(@Body() dto: CreateCuentaDto) {
    return this.service.createCuenta(dto);
  }

  @Get('periodos')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Periodos contables' })
  async getPeriodos() {
    return this.service.getPeriodos();
  }

  @Post('periodos')
  @Permissions('inventory.create')
  @ApiOperation({ summary: 'Crear periodo contable' })
  async createPeriodo(@Body() dto: CreatePeriodoDto) {
    return this.service.createPeriodo(dto);
  }

  @Post('periodos/:id/cerrar')
  @Permissions('inventory.update')
  @ApiOperation({ summary: 'Cerrar periodo contable' })
  async closePeriodo(@Param('id') id: string) {
    return this.service.closePeriodo(+id);
  }

  @Get('tipos-poliza')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Tipos de poliza' })
  async getTiposPoliza() {
    return this.service.getTiposPoliza();
  }

  @Get('polizas')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Listar polizas' })
  async getPolizas(@Query() query: any) {
    return this.service.getPolizas(query);
  }

  @Get('polizas/:id')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Obtener poliza' })
  async getPoliza(@Param('id') id: string) {
    return this.service.getPoliza(+id);
  }

  @Post('polizas')
  @Permissions('inventory.create')
  @ApiOperation({ summary: 'Crear poliza contable' })
  async createPoliza(@Body() dto: CreatePolizaDto, @CurrentUser() user: any) {
    return this.service.createPoliza(dto, user?.id || user?.userId || 1);
  }

  @Post('polizas/:id/cancelar')
  @Permissions('inventory.update')
  @ApiOperation({ summary: 'Cancelar poliza contable' })
  async cancelPoliza(@Param('id') id: string) {
    return this.service.cancelPoliza(+id);
  }

  @Get('balanza/:periodoId')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Balanza de comprobacion' })
  async getBalanza(@Param('periodoId') periodoId: string) {
    return this.service.getBalanzaComprobacion(+periodoId);
  }
}
