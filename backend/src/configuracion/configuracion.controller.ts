import { Controller, Get, Put, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ConfiguracionService } from './configuracion.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Audit } from '../common/decorators/audit.decorator';

@ApiTags('Configuración General')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('configuracion')
export class ConfiguracionController {
  constructor(private readonly service: ConfiguracionService) {}

  @Get()
  @Permissions('configuracion.read')
  @ApiOperation({ summary: 'Obtener configuración general' })
  async get() {
    return this.service.get();
  }

  @Put()
  @Permissions('configuracion.update')
  @Audit('CONFIGURACION', 'ACTUALIZAR', 'WARNING')
  @ApiOperation({ summary: 'Actualizar configuración general' })
  async update(@Body() data: any) {
    return this.service.update(data);
  }
}
