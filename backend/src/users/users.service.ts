import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto, UpdateUserDto } from './dto/create-user.dto';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async findAll(query: { page?: number; limit?: number; search?: string; estatus?: string }) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.estatus) where.estatus = query.estatus;
    if (query.search) {
      where.OR = [
        { nombre: { contains: query.search, mode: 'insensitive' } },
        { apellidos: { contains: query.search, mode: 'insensitive' } },
        { username: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.usuario.findMany({
        where,
        skip,
        take: limit,
        include: {
          roles: { include: { rol: true } },
          sucursal: { select: { id: true, nombre: true } },
          almacen: { select: { id: true, nombre: true } },
          tenant: { select: { id: true, nombre: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.usuario.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: number) {
    const user = await this.prisma.usuario.findUnique({
      where: { id },
      include: {
        roles: { include: { rol: { include: { permisos: { include: { permiso: true } } } } } },
        sucursal: true,
        almacen: true,
      },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    return user;
  }

  async create(dto: CreateUserDto) {
    const existing = await this.prisma.usuario.findFirst({
      where: { OR: [{ username: dto.username }, { email: dto.email }] },
    });
    if (existing) throw new ConflictException('El usuario o email ya existe');

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const user = await this.prisma.usuario.create({
      data: {
        username: dto.username,
        email: dto.email,
        passwordHash,
        nombre: dto.nombre,
        apellidos: dto.apellidos,
        telefono: dto.telefono,
        sucursalId: dto.sucursalId,
        almacenId: dto.almacenId,
        tenantId: dto.tenantId,
        roles: dto.roleIds?.length
          ? { create: dto.roleIds.map((rolId) => ({ rolId })) }
          : undefined,
      },
      include: { roles: { include: { rol: true } } },
    });

    return user;
  }

  async update(id: number, dto: UpdateUserDto) {
    const user = await this.prisma.usuario.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Usuario no encontrado');

    if (dto.roleIds !== undefined) {
      await this.prisma.usuariosRoles.deleteMany({ where: { usuarioId: id } });
      if (dto.roleIds.length > 0) {
        await this.prisma.usuariosRoles.createMany({
          data: dto.roleIds.map((rolId) => ({ usuarioId: id, rolId })),
        });
      }
    }

    return this.prisma.usuario.update({
      where: { id },
      data: {
        email: dto.email,
        nombre: dto.nombre,
        apellidos: dto.apellidos,
        telefono: dto.telefono,
        sucursalId: dto.sucursalId,
        almacenId: dto.almacenId,
        tenantId: dto.tenantId,
        estatus: dto.estatus as any,
      },
      include: { roles: { include: { rol: true } } },
    });
  }

  async remove(id: number) {
    const user = await this.prisma.usuario.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    return this.prisma.usuario.update({
      where: { id },
      data: { estatus: 'INACTIVO' },
    });
  }
}
