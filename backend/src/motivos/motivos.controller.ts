import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { MotivosService } from './motivos.service';
import { CreateMotivoDto, UpdateMotivoDto } from './motivos.dto';

@ApiTags('Motivos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('motivos')
export class MotivosController {
  constructor(private readonly service: MotivosService) {}

  // Lectura abierta a cualquier usuario con sesión: la caja necesita la lista para cancelar o retirar.
  @Get()
  @ApiOperation({ summary: 'Motivos por tipo (CANCELACION, DEVOLUCION, RETIRO, AJUSTE, MERMA, TRASPASO, VISITA, NO_ENTREGA)' })
  findAll(@Query('tipo') tipo?: string, @Query('todos') todos?: string) {
    return this.service.findAll(tipo, todos === 'true');
  }

  @Post()
  @Permissions('motivos.create')
  @Audit('MOTIVO', 'CREAR')
  create(@Body() dto: CreateMotivoDto) {
    return this.service.create(dto);
  }

  @Put(':id')
  @Permissions('motivos.update')
  @Audit('MOTIVO', 'ACTUALIZAR')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateMotivoDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @Permissions('motivos.delete')
  @Audit('MOTIVO', 'DESACTIVAR')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.desactivar(id);
  }
}
