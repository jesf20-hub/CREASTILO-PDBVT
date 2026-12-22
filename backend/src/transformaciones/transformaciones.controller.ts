import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { TransformacionesService } from './transformaciones.service';
import { CancelarTransformacionDto, CrearTransformacionDto } from './transformaciones.dto';

type Tenant = number | null;

@ApiTags('Transformaciones')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('transformaciones')
export class TransformacionesController {
  constructor(private readonly service: TransformacionesService) {}

  @Get()
  @Permissions('transformaciones.read')
  findAll(@Query() query: any, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.findAll(query, tenantId);
  }

  @Get(':id')
  @Permissions('transformaciones.read')
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.findOne(id, tenantId);
  }

  @Post()
  @Permissions('transformaciones.create')
  @Audit('TRANSFORMACION', 'CREAR')
  @ApiOperation({ summary: 'Partir, reempacar o armar: consume entradas por PEPS y produce salidas con su costo' })
  create(@Body() dto: CrearTransformacionDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.create(dto, userId, tenantId);
  }

  @Post(':id/cancelar')
  @Permissions('transformaciones.delete')
  @Audit('TRANSFORMACION', 'CANCELAR', 'WARNING')
  cancelar(@Param('id', ParseIntPipe) id: number, @Body() dto: CancelarTransformacionDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.cancelar(id, dto, userId, tenantId);
  }
}
