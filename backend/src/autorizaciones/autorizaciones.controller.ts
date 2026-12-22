import { Body, Controller, Get, Param, ParseIntPipe, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { AutorizacionesService, AutorizacionesQuery } from './autorizaciones.service';
import { AsignarPinDto, MiPinDto } from './autorizaciones.dto';

@ApiTags('Autorizaciones')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('autorizaciones')
export class AutorizacionesController {
  constructor(private readonly service: AutorizacionesService) {}

  @Get()
  @Permissions('autorizaciones.read')
  @ApiOperation({ summary: 'Reporte de operaciones autorizadas con PIN' })
  findAll(@Query() query: AutorizacionesQuery, @CurrentUser('tenantId') tenantId: number | null) {
    return this.service.findAll(query, tenantId);
  }

  @Get('mi-pin')
  @ApiOperation({ summary: '¿Puedo autorizar y ya tengo PIN?' })
  estadoMiPin(@CurrentUser('id') userId: number) {
    return this.service.estadoMiPin(userId);
  }

  @Put('mi-pin')
  @Permissions('autorizaciones.approve')
  @Audit('PIN_SUPERVISOR', 'CAMBIAR_PROPIO')
  @ApiOperation({ summary: 'Cambiar o quitar mi PIN de supervisor' })
  cambiarMiPin(@CurrentUser('id') userId: number, @Body() dto: MiPinDto) {
    return this.service.cambiarMiPin(userId, dto.password, dto.pin);
  }

  @Put('pin/:usuarioId')
  @Permissions('users.update')
  @Audit('PIN_SUPERVISOR', 'ASIGNAR', 'WARNING')
  @ApiOperation({ summary: 'Asignar o quitar el PIN de supervisor de otra persona' })
  asignarPin(@Param('usuarioId', ParseIntPipe) usuarioId: number, @Body() dto: AsignarPinDto) {
    return this.service.asignarPin(usuarioId, dto.pin);
  }
}
