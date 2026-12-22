import { Controller, Get, Post, Delete, Param, Body, Query, Res, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PospdvService } from './pospdv.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CreateSaleDto } from '../sales/dto/sale.dto';
import { RetiroDto, DevolucionPosDto } from './dto/pospdv.dto';

@ApiTags('POS PDV')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('pospdv')
export class PospdvController {
  constructor(private readonly service: PospdvService) {}

  // ==================== VENTA POS ====================

  @Post('sale')
  @Permissions('sales.create')
  @ApiOperation({ summary: 'Crear venta en POS' })
  async crearVenta(@Body() dto: CreateSaleDto, @CurrentUser('id') userId: number) {
    return this.service.crearVenta(dto, userId);
  }

  @Get('sale/:id/ticket')
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Ticket de venta (thermal o html)' })
  async ticket(@Param('id') id: string, @Query('format') format: string, @Query('ancho') ancho: string, @Res() res: any) {
    const ticket = await this.service.generarTicket(+id, (format as any) || 'html', ancho === '58' ? 58 : 80);
    res.setHeader('Content-Type', format === 'thermal' ? 'text/plain; charset=utf-8' : 'text/html');
    return res.send(ticket);
  }

  // ==================== HOLD / RECALL ====================

  @Post('sale/hold')
  @Permissions('sales.create')
  @ApiOperation({ summary: 'Pausar venta (hold)' })
  async holdVenta(@Body() dto: any, @CurrentUser('id') userId: number) {
    return this.service.holdVenta(dto, userId);
  }

  @Get('sale/hold')
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Listar ventas pausadas' })
  async getHoldVentas(@CurrentUser('id') userId: number) {
    return this.service.getHoldVentas(userId);
  }

  @Post('sale/hold/:id/recall')
  @Permissions('sales.create')
  @ApiOperation({ summary: 'Recuperar venta pausada' })
  async recallHold(@Param('id') id: string) {
    return this.service.recallHold(id);
  }

  // ==================== BUSQUEDA RAPIDA ====================

  @Get('products/search')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Busqueda rapida de productos' })
  async buscarProductos(@Query('q') q: string) { return this.service.buscarProductos(q || ''); }

  @Get('products/fast')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Productos mas vendidos (botones rapidos)' })
  async productosRapidos() { return this.service.productosRapidos(); }

  @Get('products/suggested/:productoId')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Productos sugeridos relacionados' })
  async sugeridos(@Param('productoId') id: string) { return this.service.productosSugeridos(+id); }

  @Get('clients/search')
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Busqueda rapida de clientes' })
  async buscarClientes(@Query('q') q: string) { return this.service.buscarClientes(q || ''); }

  @Post('clients/quick')
  @Permissions('sales.create')
  @ApiOperation({ summary: 'Crear cliente rapido' })
  async crearClienteRapido(@Body() data: any) { return this.service.crearClienteRapido(data); }

  // ==================== NOTA DE VENTA ====================

  @Post('nota-venta')
  @Permissions('sales.create')
  @ApiOperation({ summary: 'Crear nota de venta (remision directa)' })
  async notaVenta(@Body() dto: any, @CurrentUser('id') userId: number) {
    return this.service.notaVenta(dto, userId);
  }

  // ==================== DEVOLUCION POS ====================

  @Post('devolucion')
  @Permissions('sales.create')
  @ApiOperation({ summary: 'Procesar devolucion desde POS' })
  async devolucion(@Body() dto: DevolucionPosDto, @CurrentUser('id') userId: number) {
    return this.service.devolucionPos(dto, userId);
  }

  // ==================== CORTES DE CAJA ====================

  @Get('cortes')
  @Permissions('cortes.read')
  async listarCortes(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) { return this.service.listarCortes(query, tenantId); }

  @Get('corte/current/:sucursalId')
  @Permissions('cortes.read')
  async corteActual(@Param('sucursalId') id: string, @CurrentUser('tenantId') tenantId: number | null) { return this.service.corteActual(+id, tenantId); }

  @Post('corte/open')
  @Permissions('cortes.create')
  async abrirCorte(@Body() d: any, @CurrentUser('id') u: number) { return this.service.abrirCorte(d, u); }

  @Post('corte/:id/close')
  @Permissions('cortes.close')
  async cerrarCorte(@Param('id') id: string, @Body() d: any, @CurrentUser('id') u: number) {
    return this.service.cerrarCorte(+id, d, u);
  }

  // ==================== RETIROS / ENTRADAS ====================

  @Post('corte/retiro')
  @Permissions('cortes.create')
  @ApiOperation({ summary: 'Registrar retiro de efectivo' })
  async retiro(@Body() d: RetiroDto, @CurrentUser('id') u: number) { return this.service.retiro(d, u); }

  @Get('corte/efectivo/:sucursalId')
  @Permissions('cortes.read')
  @ApiOperation({ summary: 'Efectivo en caja contra el límite (aviso de retiro)' })
  async estadoEfectivo(@Param('sucursalId') id: string, @CurrentUser('tenantId') tenantId: number | null) {
    return this.service.estadoEfectivo(+id, tenantId);
  }

  @Post('corte/entrada')
  @Permissions('cortes.create')
  @ApiOperation({ summary: 'Registrar entrada de efectivo' })
  async entrada(@Body() d: any, @CurrentUser('id') u: number) { return this.service.entrada(d, u); }

  @Get('corte/:id/movimientos')
  @Permissions('cortes.read')
  @ApiOperation({ summary: 'Movimientos del corte (retiros/entradas)' })
  async movimientosCorte(@Param('id') id: string) { return this.service.getMovimientosCorte(+id); }

  // ==================== REPORTE X ====================

  @Get('corte/reporte-x/:sucursalId')
  @Permissions('cortes.read')
  @ApiOperation({ summary: 'Reporte X (corte parcial)' })
  async reporteX(@Param('sucursalId') id: string, @CurrentUser('tenantId') tenantId: number | null) { return this.service.reporteX(+id, tenantId); }
}
