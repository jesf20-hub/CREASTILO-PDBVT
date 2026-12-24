import { Controller, Get, Post, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PurchasesService } from './purchases.service';
import { AutoPoService } from './auto-po.service';
import { CreatePurchaseOrderDto, ReceivePurchaseDto } from './dto/purchase.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';

@ApiTags('Compras')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('purchases')
export class PurchasesController {
  constructor(
    private readonly purchasesService: PurchasesService,
    private readonly autoPoService: AutoPoService,
  ) {}

  @Get('orders')
  @Permissions('purchases.read')
  @ApiOperation({ summary: 'Listar órdenes de compra' })
  async findAllOrders(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) {
    return this.purchasesService.findAllOrders(query, tenantId);
  }

  @Get('orders/:id')
  @Permissions('purchases.read')
  @ApiOperation({ summary: 'Obtener orden de compra' })
  async findOrder(@Param('id') id: string, @CurrentUser('tenantId') tenantId: number | null) {
    return this.purchasesService.findOrder(+id, tenantId);
  }

  @Post('orders')
  @Permissions('purchases.create')
  @ApiOperation({ summary: 'Crear orden de compra' })
  async createOrder(@Body() dto: CreatePurchaseOrderDto, @CurrentUser('id') userId: number) {
    return this.purchasesService.createOrder(dto, userId);
  }

  @Post('orders/:id/approve')
  @Permissions('purchases.approve')
  @Audit('ORDEN_COMPRA', 'APROBAR')
  @ApiOperation({ summary: 'Aprobar orden de compra' })
  async approveOrder(
    @Param('id') id: string,
    @CurrentUser('id') userId: number,
    @CurrentUser('tenantId') tenantId: number | null,
  ) {
    return this.purchasesService.approveOrder(+id, userId, tenantId);
  }

  @Post('orders/:id/cancel')
  @Permissions('purchases.cancel')
  @Audit('ORDEN_COMPRA', 'CANCELAR', 'WARNING')
  @ApiOperation({ summary: 'Cancelar orden de compra' })
  async cancelOrder(
    @Param('id') id: string,
    @Body('motivo') motivo: string,
    @CurrentUser('id') userId: number,
    @CurrentUser('tenantId') tenantId: number | null,
  ) {
    return this.purchasesService.cancelOrder(+id, motivo, userId, tenantId);
  }

  @Post('receive')
  @Permissions('purchases.receive')
  @Audit('ORDEN_COMPRA', 'RECIBIR_MERCANCIA')
  @ApiOperation({ summary: 'Recibir mercancía (contra OC)' })
  async receive(@Body() dto: ReceivePurchaseDto, @CurrentUser('id') userId: number) {
    return this.purchasesService.receive(dto, userId);
  }

  @Post('auto-generate')
  @Permissions('purchases.create')
  @ApiOperation({ summary: 'Generar OC automáticas desde puntos de reorden' })
  async autoGenerate(@Body() dto: { sucursalId: number; almacenId: number }, @CurrentUser('id') userId: number) {
    return this.autoPoService.generarOrdenesAutomaticas(dto.sucursalId, dto.almacenId, userId);
  }
}
