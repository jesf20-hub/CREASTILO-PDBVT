import { Controller, Get, Post, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { EcommerceService } from './ecommerce.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@Controller('ecommerce')
export class EcommerceController {
  constructor(private readonly service: EcommerceService) {}

  // ================= PUBLIC =================

  @Get('products')
  @ApiOperation({ summary: 'Catalogo publico de productos' })
  async getProducts(@Query() query: any) {
    return this.service.getPublicProducts(query);
  }

  @Get('products/:id')
  @ApiOperation({ summary: 'Detalle publico de producto' })
  async getProduct(@Param('id') id: string) {
    return this.service.getPublicProduct(+id);
  }

  @Get('categories')
  @ApiOperation({ summary: 'Categorias publicas' })
  async getCategories() {
    return this.service.getPublicCategories();
  }

  @Post('checkout')
  @ApiOperation({ summary: 'Crear orden de compra (checkout)' })
  async checkout(@Body() data: any) {
    return this.service.checkout(data);
  }

  // ================= ADMIN =================

  @Get('ordenes')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('inventory.read')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Listar ordenes ecommerce' })
  async getOrdenes(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) {
    return this.service.getOrdenes(query, tenantId);
  }

  @Get('ordenes/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('inventory.read')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Obtener orden ecommerce' })
  async getOrden(@Param('id') id: string, @CurrentUser('tenantId') tenantId: number | null) {
    return this.service.getOrden(+id, tenantId);
  }

  @Post('ordenes/:id/confirmar')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('inventory.update')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Confirmar orden y crear venta' })
  async confirmar(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.service.confirmarOrden(+id, userId);
  }
}
