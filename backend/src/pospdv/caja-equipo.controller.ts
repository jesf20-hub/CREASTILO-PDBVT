import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { CajaEquipoService } from './caja-equipo.service';
import { AbrirCajonDto, ConfigEquipoDto } from './caja-equipo.dto';

@ApiTags('POS - Equipo de la caja')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('pospdv/equipo')
export class CajaEquipoController {
  constructor(private readonly service: CajaEquipoService) {}

  @Get('config')
  @Permissions('sales.create', 'sales.read', 'configuracion.read')
  @ApiOperation({ summary: 'Etiquetas de báscula y cajón (lo que la caja necesita del servidor)' })
  config() {
    return this.service.config();
  }

  @Put('config')
  @Permissions('configuracion.update')
  @Audit('CONFIGURACION', 'EQUIPO_CAJA')
  guardarConfig(@Body() dto: ConfigEquipoDto) {
    return this.service.guardarConfig(dto);
  }

  @Get('codigo/:codigo')
  @Permissions('sales.create', 'inventory.read')
  @ApiOperation({ summary: 'Lee un código escaneado: etiqueta de báscula (producto y kilos) o código de producto' })
  leerCodigo(
    @Param('codigo') codigo: string,
    @Query('clienteId') clienteId?: string,
    @Query('modo') modo?: string,
    @Query('plu') plu?: string,
  ) {
    return this.service.leerCodigo(codigo, { clienteId: clienteId ? Number(clienteId) : undefined, modo, plu: plu ? Number(plu) : undefined });
  }

  @Post('cajon')
  @Permissions('sales.create')
  @ApiOperation({ summary: 'Autoriza abrir el cajón sin venta (PIN de supervisor) y lo anota' })
  abrirCajon(@CurrentUser('id') userId: number, @Body() dto: AbrirCajonDto) {
    return this.service.abrirCajon(userId, dto);
  }
}
