import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CommissionsService } from './commissions.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Comisiones')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('commissions')
export class CommissionsController {
  constructor(private readonly service: CommissionsService) {}

  @Get('config')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Configuración de comisiones' })
  async getConfig(@Query('vendedorId') vendedorId?: string) {
    return this.service.getConfig(vendedorId ? +vendedorId : undefined);
  }

  @Post('config')
  @Permissions('commissions.update')
  @ApiOperation({ summary: 'Guardar configuración de comisión' })
  async saveConfig(@Body() data: any) {
    return this.service.saveConfig(data);
  }

  @Put('config/:id')
  @Permissions('commissions.update')
  @ApiOperation({ summary: 'Actualizar configuración de comisión' })
  async updateConfig(@Param('id') id: string, @Body() data: any) {
    return this.service.updateConfig(+id, data);
  }

  @Delete('config/:id')
  @Permissions('commissions.update')
  @ApiOperation({ summary: 'Eliminar configuración de comisión' })
  async removeConfig(@Param('id') id: string) {
    return this.service.removeConfig(+id);
  }

  @Post('calculate')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Calcular comisiones del período' })
  async calculate(@Query('fechaInicio') fechaInicio: string, @Query('fechaFin') fechaFin: string) {
    return this.service.calculateCommissions(fechaInicio, fechaFin);
  }

  @Get('pending')
  @Permissions('reports.read')
  @ApiOperation({ summary: 'Comisiones pendientes de pago' })
  async getPending() {
    return this.service.getPending();
  }

  @Post('pay/:id')
  @Permissions('commissions.update')
  @ApiOperation({ summary: 'Pagar comisión individual' })
  async pay(@Param('id') id: string, @CurrentUser('id') userId: number) {
    return this.service.payCommission(+id, userId);
  }

  @Post('pay-batch/:vendedorId')
  @Permissions('commissions.update')
  @ApiOperation({ summary: 'Pagar todas las comisiones de un vendedor' })
  async payBatch(@Param('vendedorId') vendedorId: string, @CurrentUser('id') userId: number) {
    return this.service.payBatch(+vendedorId, userId);
  }
}
