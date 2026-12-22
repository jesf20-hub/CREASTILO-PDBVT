import { Controller, Get, Post, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import { AdjustInventoryDto, TransferInventoryDto, InventoryFilterDto, MovementFilterDto } from './dto/inventory.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';

@ApiTags('Inventarios')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Consultar inventario' })
  async getInventory(@Query() query: InventoryFilterDto, @CurrentUser('tenantId') tenantId: number | null) {
    return this.inventoryService.getInventory(query, tenantId);
  }

  @Get('movements')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Historial de movimientos' })
  async getMovements(@Query() query: MovementFilterDto, @CurrentUser('tenantId') tenantId: number | null) {
    return this.inventoryService.getMovements(query, tenantId);
  }

  @Post('adjust')
  @Permissions('inventory.adjust')
  @Audit('INVENTARIO', 'AJUSTAR', 'WARNING')
  @ApiOperation({ summary: 'Ajuste de inventario' })
  async adjust(@Body() dto: AdjustInventoryDto, @CurrentUser('id') userId: number) {
    return this.inventoryService.adjust(dto, userId);
  }

  @Post('transfer')
  @Permissions('inventory.transfer')
  @Audit('INVENTARIO', 'TRASPASAR')
  @ApiOperation({ summary: 'Traspaso entre almacenes' })
  async transfer(@Body() dto: TransferInventoryDto, @CurrentUser('id') userId: number) {
    return this.inventoryService.transfer(dto, userId);
  }

  @Get('lotes')
  @Permissions('inventory.read')
  @ApiOperation({ summary: 'Listar lotes/caducidades' })
  async findLotes(@Query() query: any) {
    return this.inventoryService.findLotes(query);
  }
}
