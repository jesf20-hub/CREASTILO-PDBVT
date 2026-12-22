import { Controller, Get, Post, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CortesService } from './cortes.service';
import { AbrirCorteDto, CerrarCorteDto } from './dto/corte.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';

@ApiTags('Cortes de Caja')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('cortes')
export class CortesController {
  constructor(private readonly service: CortesService) {}

  @Get()
  @Permissions('cortes.read')
  @ApiOperation({ summary: 'Listar cortes de caja' })
  async findAll(@Query() query: any, @CurrentUser('tenantId') tenantId: number | null) {
    return this.service.findAll(query, tenantId);
  }

  @Get('current/:sucursalId')
  @Permissions('cortes.read')
  @ApiOperation({ summary: 'Obtener corte abierto actual' })
  async findCurrent(@Param('sucursalId') sucursalId: string, @CurrentUser('tenantId') tenantId: number | null) {
    return this.service.findCurrent(+sucursalId, tenantId);
  }

  @Post()
  @Permissions('cortes.create')
  @ApiOperation({ summary: 'Abrir corte de caja' })
  async abrir(@Body() dto: AbrirCorteDto, @CurrentUser('id') userId: number) {
    return this.service.abrir(dto, userId);
  }

  @Post(':id/cerrar')
  @Permissions('cortes.close')
  @Audit('CORTE_CAJA', 'CERRAR')
  @ApiOperation({ summary: 'Cerrar corte de caja' })
  async cerrar(@Param('id') id: string, @Body() dto: CerrarCorteDto, @CurrentUser('id') userId: number) {
    return this.service.cerrar(+id, dto, userId);
  }
}
