import { Controller, Get, Post, Put, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CfdiService } from './cfdi.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Audit } from '../common/decorators/audit.decorator';

@ApiTags('CFDI 4.0 - Facturación Electrónica')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('cfdi')
export class CfdiController {
  constructor(private readonly cfdiService: CfdiService) {}

  @Get('catalogos/:tipo')
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Obtener catálogo SAT por tipo (REGIMEN_FISCAL, USO_CFDI, FORMA_PAGO, METODO_PAGO)' })
  async getCatalogo(@Param('tipo') tipo: string) {
    return this.cfdiService.getCatalogo(tipo);
  }

  @Get('config')
  @Permissions('configuracion.read')
  @ApiOperation({ summary: 'Obtener configuración CFDI' })
  async getConfig() {
    return this.cfdiService.getConfig();
  }

  @Put('config')
  @Permissions('configuracion.update')
  @ApiOperation({ summary: 'Actualizar o crear configuración CFDI' })
  async updateConfig(@Body() data: any) {
    return this.cfdiService.updateConfig(data);
  }

  @Post('config/upsert')
  @Permissions('configuracion.update')
  @ApiOperation({ summary: 'Crear o actualizar configuración CFDI' })
  async upsertConfig(@Body() data: any) {
    return this.cfdiService.updateConfig(data);
  }

  @Get('invoices')
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Listar facturas electrónicas' })
  async getFacturas(@Query() query: any) {
    return this.cfdiService.getFacturas(query);
  }

  @Post('stamp/:ventaId')
  @Permissions('sales.create')
  @ApiOperation({ summary: 'Timbrar factura (generar CFDI)' })
  async timbrar(@Param('ventaId') ventaId: string) {
    return this.cfdiService.timbrarFactura(+ventaId);
  }

  @Get('test-pac')
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Verificar conexion con PAC' })
  async testPac() {
    return this.cfdiService.testPacConnection();
  }

  @Post('cancel/:ventaId')
  @Permissions('sales.cancel')
  @Audit('CFDI', 'CANCELAR', 'WARNING')
  @ApiOperation({ summary: 'Cancelar CFDI' })
  async cancelar(@Param('ventaId') ventaId: string, @Body('motivo') motivo: string) {
    return this.cfdiService.cancelarFactura(+ventaId, motivo);
  }
}
