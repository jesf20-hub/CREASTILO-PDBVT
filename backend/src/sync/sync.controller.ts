import { Body, Controller, createParamDecorator, ExecutionContext, Get, HttpCode, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { SyncNubeService } from './sync-nube.service';
import { SyncTiendaService } from './sync-tienda.service';
import { SyncTokenGuard } from './sync-token.guard';
import { BajarDto, LatidoDto, SubirDto } from './sync.dto';
import { modoServidor } from './modo';

const SucursalSync = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().sucursalSync as number);

/** Pantalla "Sincronización": estado de las tiendas (principal) o de esta tienda. */
@ApiTags('Sincronización')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('sync')
export class SyncController {
  constructor(private readonly nube: SyncNubeService, private readonly tienda: SyncTiendaService) {}

  @Get('estado')
  @Permissions('configuracion.read', 'cortes.close')
  @ApiOperation({ summary: 'Modo del servidor; en una tienda, cómo va su sincronización' })
  estado() {
    return this.tienda.estado();
  }

  @Post('ahora')
  @HttpCode(200)
  @Permissions('configuracion.read', 'cortes.close')
  @ApiOperation({ summary: 'Tienda: sincroniza en este momento (baja catálogos y sube lo pendiente)' })
  ahora() {
    return this.tienda.sincronizar();
  }

  @Get('tiendas')
  @Permissions('configuracion.read')
  @ApiOperation({ summary: 'Principal: cada sucursal y si su servidor de tienda está al día' })
  async tiendas() {
    return { modo: modoServidor(), tiendas: modoServidor() === 'NUBE' ? await this.nube.tiendas() : [] };
  }

  @Post('tiendas/:sucursalId/token')
  @HttpCode(200)
  @Permissions('configuracion.update')
  @Audit('SYNC_TIENDA', 'GENERAR_TOKEN', 'WARNING')
  @ApiOperation({ summary: 'Principal: genera el token de la tienda (se muestra una sola vez)' })
  generarToken(@Param('sucursalId', ParseIntPipe) sucursalId: number) {
    return this.nube.generarToken(sucursalId);
  }

  @Post('tiendas/:sucursalId/desactivar')
  @HttpCode(200)
  @Permissions('configuracion.update')
  @Audit('SYNC_TIENDA', 'DESACTIVAR', 'WARNING')
  @ApiOperation({ summary: 'Principal: deja de aceptar la sincronización de esa tienda' })
  desactivar(@Param('sucursalId', ParseIntPipe) sucursalId: number) {
    return this.nube.desactivar(sucursalId);
  }
}

/** Lo que llama el servidor de una tienda; se autentica con su token, no con usuario. */
@ApiTags('Sincronización')
@ApiHeader({ name: 'X-Sucursal', required: true })
@ApiHeader({ name: 'X-Sync-Token', required: true })
@UseGuards(SyncTokenGuard)
@Controller('sync/nube')
export class SyncNubeController {
  constructor(private readonly nube: SyncNubeService) {}

  @Post('bajar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Catálogos cambiados después de los cursores de la tienda' })
  bajar(@SucursalSync() sucursalId: number, @Body() dto: BajarDto) {
    return this.nube.bajar(sucursalId, dto.cursores ?? {}, !!dto.inicial);
  }

  @Post('subir')
  @HttpCode(200)
  @ApiOperation({ summary: 'Ventas, lotes, movimientos, mermas, existencias, cortes y clientes de la tienda' })
  subir(@SucursalSync() sucursalId: number, @Body() dto: SubirDto) {
    return this.nube.subir(sucursalId, dto.tabla, dto.filas);
  }

  @Post('latido')
  @HttpCode(200)
  @ApiOperation({ summary: 'La tienda avisa cuánto le falta por subir y su último error' })
  latido(@SucursalSync() sucursalId: number, @Body() dto: LatidoDto) {
    return this.nube.latido(sucursalId, dto);
  }
}
