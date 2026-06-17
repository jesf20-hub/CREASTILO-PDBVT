import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRolDto, UpdateRolDto, AssignPermisosDto } from './dto/roles.dto';

@Injectable()
export class RolesService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    return this.prisma.rol.findMany({
      where: { estatus: 'ACTIVO' },
      include: { _count: { select: { usuarios: true, permisos: true } } },
      orderBy: { nivel: 'asc' },
    });
  }

  async findOne(id: number) {
    const rol = await this.prisma.rol.findUnique({
      where: { id },
      include: { permisos: { include: { permiso: true } }, _count: { select: { usuarios: true } } },
    });
    if (!rol) throw new NotFoundException('Rol no encontrado');
    return rol;
  }

  async create(dto: CreateRolDto) {
    return this.prisma.rol.create({ data: { nombre: dto.nombre, descripcion: dto.descripcion, nivel: dto.nivel || 1 } });
  }

  async update(id: number, dto: UpdateRolDto) {
    const rol = await this.prisma.rol.findUnique({ where: { id } });
    if (!rol) throw new NotFoundException('Rol no encontrado');
    return this.prisma.rol.update({ where: { id }, data: dto });
  }

  async findAllPermisos() {
    return this.prisma.permiso.findMany({ orderBy: [{ recurso: 'asc' }, { accion: 'asc' }] });
  }

  async assignPermisos(id: number, dto: AssignPermisosDto) {
    const rol = await this.prisma.rol.findUnique({ where: { id } });
    if (!rol) throw new NotFoundException('Rol no encontrado');

    await this.prisma.rolesPermisos.deleteMany({ where: { rolId: id } });

    if (dto.permisoIds.length > 0) {
      await this.prisma.rolesPermisos.createMany({
        data: dto.permisoIds.map((permisoId) => ({ rolId: id, permisoId })),
      });
    }

    return this.prisma.rol.findUnique({
      where: { id },
      include: { permisos: { include: { permiso: true } } },
    });
  }
}
