import { Controller, Get, Post, Put, Param, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CajasService } from './cajas.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Cajas')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('cajas')
export class CajasController {
  constructor(private readonly service: CajasService) {}

  @Get()
  @Permissions('inventory.read')
  async findAll(@CurrentUser('tenantId') tenantId: number | null) { return this.service.findAll(tenantId); }

  @Get(':id')
  @Permissions('inventory.read')
  async findOne(@Param('id') id: string, @CurrentUser('tenantId') tenantId: number | null) { return this.service.findOne(+id, tenantId); }

  @Post()
  @Permissions('inventory.create')
  async create(@Body() d: any) { return this.service.create(d); }

  @Put(':id')
  @Permissions('inventory.update')
  async update(@Param('id') id: string, @Body() d: any) { return this.service.update(+id, d); }

  @Post(':id/deactivate')
  @Permissions('inventory.update')
  async deactivate(@Param('id') id: string) { return this.service.deactivate(+id); }
}
