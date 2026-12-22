import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { VisitasService } from './visitas.service';
import { CarteraClienteDto, VisitaSinVentaDto } from './visitas.dto';

@ApiTags('Visitas')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('visitas')
export class VisitasController {
  constructor(private readonly service: VisitasService) {}

  @Get()
  @Permissions('visitas.read')
  findAll(@Query() query: any) {
    return this.service.findAll(query);
  }

  @Get('agenda')
  @Permissions('visitas.read')
  @ApiOperation({ summary: 'Clientes que tocan ese día (por omisión: hoy y el usuario actual)' })
  agenda(@Query('vendedorId') vendedorId: string | undefined, @Query('fecha') fecha: string | undefined, @CurrentUser('id') userId: number) {
    return this.service.agenda(vendedorId ? Number(vendedorId) : userId, fecha || undefined);
  }

  @Get('resumen')
  @Permissions('visitas.read')
  @ApiOperation({ summary: 'Planeadas, visitadas, efectividad, cobertura y motivos sin venta' })
  resumen(@Query() query: any) {
    return this.service.resumen(query);
  }

  @Get('cartera')
  @Permissions('visitas.read')
  cartera(@Query('vendedorId') vendedorId?: string, @Query('sinAsignar') sinAsignar?: string) {
    return this.service.cartera(vendedorId ? Number(vendedorId) : null, sinAsignar === 'true');
  }

  @Put('cartera/:clienteId')
  @Permissions('clients.update')
  @Audit('CLIENTE', 'CARTERA')
  asignarCartera(@Param('clienteId', ParseIntPipe) clienteId: number, @Body() dto: CarteraClienteDto) {
    return this.service.asignarCartera(clienteId, dto);
  }

  @Post('sin-venta')
  @Permissions('visitas.create')
  @Audit('VISITA', 'SIN_VENTA')
  sinVenta(@Body() dto: VisitaSinVentaDto, @CurrentUser('id') userId: number) {
    return this.service.sinVenta(dto, userId);
  }
}
