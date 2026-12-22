import { Controller, Get, Post, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SalesService } from './sales.service';
import { FacturacionService } from './facturacion.service';
import { CancelSaleDto } from './dto/sale.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';

@ApiTags('Ventas y Facturacion')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('sales')
export class SalesController {
  constructor(
    private readonly salesService: SalesService,
    private readonly facturacion: FacturacionService,
  ) {}

  // ==================== HISTORIAL VENTAS ====================

  @Get()
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Historial de ventas' })
  async findAll(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) {
    return this.salesService.findAll(query, tenantId);
  }

  // ==================== REMISIONES A CLIENTES ====================

  @Get('remisiones')
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Listar remisiones (notas de entrega)' })
  async getRemisiones(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) {
    return this.facturacion.getRemisiones(query, tenantId);
  }

  @Get('remisiones/:id')
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Detalle de remision' })
  async getRemision(@Param('id') id: string, @CurrentUser('tenantId') tenantId: number | null) {
    return this.facturacion.getRemision(+id, tenantId);
  }

  @Post('remisiones')
  @Permissions('sales.create')
  @ApiOperation({ summary: 'Crear remision (nota de entrega)' })
  async crearRemision(@Body() data: any, @CurrentUser('id') userId: number) {
    return this.facturacion.crearRemision(data, userId);
  }

  @Post('remisiones/:id/entregar')
  @Permissions('sales.update')
  @ApiOperation({ summary: 'Marcar remision como entregada' })
  async entregarRemision(@Param('id') id: string) {
    return this.facturacion.entregarRemision(+id);
  }

  @Post('remisiones/:id/facturar')
  @Permissions('sales.create')
  @ApiOperation({ summary: 'Convertir remision a factura (CFDI)' })
  async facturarRemision(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.facturacion.facturarRemision(+id, userId);
  }

  // ==================== FACTURAS A CLIENTES ====================

  @Get('facturas')
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Consulta de facturas a clientes' })
  async consultarFacturas(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) {
    return this.facturacion.consultarFacturas(query, tenantId);
  }

  @Post('facturas/:id/cancelar')
  @Permissions('sales.cancel')
  @Audit('FACTURA', 'CANCELAR', 'WARNING')
  @ApiOperation({ summary: 'Cancelar factura a cliente' })
  async cancelarFactura(@Param('id') id: string, @Body('motivo') motivo: string) {
    return this.facturacion.cancelarFactura(+id, motivo);
  }

  // ==================== DETALLE VENTA (al final para no atrapar otras rutas) ====================

  @Get(':id')
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Detalle de venta' })
  async findOne(@Param('id') id: string, @CurrentUser('tenantId') tenantId: number | null) {
    return this.salesService.findOne(+id, tenantId);
  }

  @Post(':id/cancel')
  @Permissions('sales.cancel')
  @Audit('VENTA', 'CANCELAR', 'WARNING')
  @ApiOperation({ summary: 'Cancelar venta' })
  async cancel(@Param('id') id: string, @Body() dto: CancelSaleDto, @CurrentUser('id') userId: number) {
    return this.salesService.cancel(+id, dto, userId);
  }
}
