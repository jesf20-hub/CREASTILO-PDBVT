import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PreciosService } from './precios.service';
import { AsignarClientesDto, GuardarRenglonesDto, ListaPrecioDto, ResolverPreciosDto } from './precios.dto';

/** Listas de precios e historial (Fase 4, ADR-014). */
@ApiTags('Precios')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('precios')
export class PreciosController {
  constructor(private readonly service: PreciosService) {}

  @Post('resolver')
  // Lo usan la caja, pedidos, cotizaciones y remisiones: basta con poder vender o cotizar.
  @Permissions('precios.read', 'sales.create', 'sales.read', 'cotizaciones.create')
  @ApiOperation({ summary: 'Precio de cada producto para un cliente y cantidad' })
  resolver(@Body() dto: ResolverPreciosDto) {
    return this.service.resolver(dto);
  }

  @Get('historial')
  @Permissions('precios.read', 'products.read')
  historial(@Query() query: any) {
    return this.service.historial(query);
  }

  @Get('listas')
  @Permissions('precios.read', 'clients.read')
  listas() {
    return this.service.listas();
  }

  @Get('listas/:id')
  @Permissions('precios.read')
  lista(@Param('id', ParseIntPipe) id: number) {
    return this.service.lista(id);
  }

  @Post('listas')
  @Permissions('precios.create')
  @Audit('LISTA_PRECIO', 'CREAR', 'INFO')
  crearLista(@Body() dto: ListaPrecioDto) {
    return this.service.crearLista(dto);
  }

  @Put('listas/:id')
  @Permissions('precios.update')
  @Audit('LISTA_PRECIO', 'ACTUALIZAR', 'INFO')
  actualizarLista(@Param('id', ParseIntPipe) id: number, @Body() dto: ListaPrecioDto) {
    return this.service.actualizarLista(id, dto);
  }

  @Delete('listas/:id')
  @Permissions('precios.delete')
  @Audit('LISTA_PRECIO', 'BORRAR', 'WARNING')
  borrarLista(@Param('id', ParseIntPipe) id: number) {
    return this.service.borrarLista(id);
  }

  @Put('listas/:id/renglones')
  @Permissions('precios.update')
  @Audit('LISTA_PRECIO', 'CAMBIAR_PRECIOS', 'WARNING')
  guardarRenglones(@Param('id', ParseIntPipe) id: number, @Body() dto: GuardarRenglonesDto, @CurrentUser('id') userId: number) {
    return this.service.guardarRenglones(id, dto, userId);
  }

  @Delete('listas/:id/renglones/:renglonId')
  @Permissions('precios.update')
  @Audit('LISTA_PRECIO', 'QUITAR_PRECIO', 'WARNING')
  borrarRenglon(@Param('id', ParseIntPipe) id: number, @Param('renglonId', ParseIntPipe) renglonId: number, @CurrentUser('id') userId: number) {
    return this.service.borrarRenglon(id, renglonId, userId);
  }

  @Put('listas/:id/clientes')
  @Permissions('precios.update')
  @Audit('LISTA_PRECIO', 'ASIGNAR_CLIENTES', 'INFO')
  asignarClientes(@Param('id', ParseIntPipe) id: number, @Body() dto: AsignarClientesDto) {
    return this.service.asignarClientes(id, dto);
  }
}
