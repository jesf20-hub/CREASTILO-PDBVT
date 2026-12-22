import { Controller, Get, Post, Put, Param, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { RolesService } from './roles.service';
import { CreateRolDto, UpdateRolDto, AssignPermisosDto } from './dto/roles.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Audit } from '../common/decorators/audit.decorator';

@ApiTags('Roles y Permisos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('roles')
export class RolesController {
  constructor(private readonly service: RolesService) {}

  @Get()
  @Permissions('roles.read')
  @ApiOperation({ summary: 'Listar roles' })
  async findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  @Permissions('roles.read')
  @ApiOperation({ summary: 'Obtener rol con permisos' })
  async findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  @Permissions('roles.create')
  @Audit('ROL', 'CREAR')
  @ApiOperation({ summary: 'Crear rol' })
  async create(@Body() dto: CreateRolDto) {
    return this.service.create(dto);
  }

  @Put(':id')
  @Permissions('roles.update')
  @Audit('ROL', 'ACTUALIZAR')
  @ApiOperation({ summary: 'Actualizar rol' })
  async update(@Param('id') id: string, @Body() dto: UpdateRolDto) {
    return this.service.update(+id, dto);
  }

  @Get('permisos/all')
  @Permissions('roles.read')
  @ApiOperation({ summary: 'Listar todos los permisos del sistema' })
  async findAllPermisos() {
    return this.service.findAllPermisos();
  }

  @Put(':id/permisos')
  @Permissions('roles.update')
  @Audit('ROL', 'ASIGNAR_PERMISOS', 'WARNING')
  @ApiOperation({ summary: 'Asignar permisos a un rol' })
  async assignPermisos(@Param('id') id: string, @Body() dto: AssignPermisosDto) {
    return this.service.assignPermisos(+id, dto);
  }
}
