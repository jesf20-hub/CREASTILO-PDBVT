import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PromotionsService } from './promotions.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';

@ApiTags('Promociones')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('promotions')
export class PromotionsController {
  constructor(private readonly service: PromotionsService) {}

  @Get()
  @Permissions('products.read')
  @ApiOperation({ summary: 'Listar promociones' })
  async findAll(@Query() query: any) {
    return this.service.findAll(query);
  }

  @Get(':id')
  @Permissions('products.read')
  @ApiOperation({ summary: 'Obtener promoción' })
  async findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  @Permissions('products.create')
  @ApiOperation({ summary: 'Crear promoción' })
  async create(@Body() data: any) {
    return this.service.create(data);
  }

  @Put(':id')
  @Permissions('products.update')
  @ApiOperation({ summary: 'Actualizar promoción' })
  async update(@Param('id') id: string, @Body() data: any) {
    return this.service.update(+id, data);
  }

  @Delete(':id')
  @Permissions('products.delete')
  @ApiOperation({ summary: 'Eliminar promoción' })
  async remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }

  @Get('product/:productoId')
  @Permissions('products.read')
  @ApiOperation({ summary: 'Obtener promociones activas para un producto' })
  async getForProduct(@Param('productoId') productoId: string, @Query('clienteId') clienteId?: string) {
    return this.service.getActiveForProduct(+productoId, clienteId ? +clienteId : undefined);
  }
}
