import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { MermasService } from './mermas.service';
import { BajaLoteDto, CancelarMermaDto, CreateMermaDto } from './mermas.dto';

type Tenant = number | null;

@ApiTags('Mermas')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('mermas')
export class MermasController {
  constructor(private readonly service: MermasService) {}

  @Get()
  @Permissions('mermas.read')
  findAll(@Query() query: any, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.findAll(query, tenantId);
  }

  @Get('estimar')
  @Permissions('mermas.create')
  estimar(@Query() query: any, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.estimar(query, tenantId);
  }

  @Get('reporte')
  @Permissions('mermas.read')
  reporte(@Query() query: any, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.reporte(query, tenantId);
  }

  @Post()
  @Permissions('mermas.create')
  @Audit('MERMA', 'CREAR')
  create(@Body() dto: CreateMermaDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.create(dto, userId, tenantId);
  }

  @Post('lote/:loteId')
  @Permissions('mermas.create')
  @Audit('MERMA', 'BAJA_LOTE')
  bajaLote(@Param('loteId', ParseIntPipe) loteId: number, @Body() dto: BajaLoteDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.bajaLote(loteId, dto, userId, tenantId);
  }

  @Post(':id/cancelar')
  @Permissions('mermas.delete')
  @Audit('MERMA', 'CANCELAR')
  cancelar(@Param('id', ParseIntPipe) id: number, @Body() dto: CancelarMermaDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: Tenant) {
    return this.service.cancelar(id, dto, userId, tenantId);
  }
}
