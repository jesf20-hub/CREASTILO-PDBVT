import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { MovilService } from './movil.service';
import { SincronizarDto } from './movil.dto';

/** App del celular: chofer (entregas) y vendedor (pedidos y visitas), sin señal. */
@ApiTags('Móvil')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Permissions('rutas.deliver', 'sales.create', 'visitas.create')
@Controller('movil')
export class MovilController {
  constructor(private readonly service: MovilService) {}

  @Get('arranque')
  @ApiOperation({ summary: 'Catálogo, motivos y el trabajo del día (rutas o agenda) para guardar en el celular' })
  arranque(@CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: number | null) {
    return this.service.arranque(userId, tenantId ?? null);
  }

  @Post('sincronizar')
  @ApiOperation({ summary: 'Aplica las operaciones hechas sin señal; cada una una sola vez (uuid)' })
  sincronizar(@Body() dto: SincronizarDto, @CurrentUser('id') userId: number, @CurrentUser('tenantId') tenantId: number | null) {
    return this.service.sincronizar(userId, tenantId ?? null, dto.operaciones);
  }
}
