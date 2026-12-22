import { Controller, Get, Post, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PedidosService } from './pedidos.service';
import { CreatePedidoDto } from './dto/pedido.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Pedidos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('pedidos')
export class PedidosController {
  constructor(private readonly pedidosService: PedidosService) {}

  @Get()
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Listar pedidos' })
  async findAll(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) {
    return this.pedidosService.findAll(query, tenantId);
  }

  @Get('ruta/:vendedorId')
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Pedidos por ruta de vendedor' })
  async getRuta(@Param('vendedorId') vendedorId: string) {
    return this.pedidosService.getRuta(+vendedorId);
  }

  @Get(':id')
  @Permissions('sales.read')
  @ApiOperation({ summary: 'Obtener pedido' })
  async findOne(@Param('id') id: string, @CurrentUser('tenantId') tenantId: number | null) {
    return this.pedidosService.findOne(+id, tenantId);
  }

  @Post()
  @Permissions('sales.create')
  @ApiOperation({ summary: 'Crear pedido' })
  async create(@Body() dto: CreatePedidoDto) {
    return this.pedidosService.create(dto);
  }

  @Post(':id/convertir')
  @Permissions('sales.create')
  @ApiOperation({ summary: 'Convertir pedido a venta' })
  async convertirAVenta(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.pedidosService.convertirAVenta(+id, userId);
  }
}
