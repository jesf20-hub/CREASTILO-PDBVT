import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SucursalesService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    return this.prisma.sucursal.findMany({
      orderBy: { nombre: 'asc' },
      include: { _count: { select: { almacenes: true, usuarios: true } } },
    });
  }

  async create(data: { codigo: string; nombre: string; direccion?: string; ciudad?: string; estado?: string; cp?: string; telefono?: string; email?: string; responsable?: string }) {
    const existing = await this.prisma.sucursal.findUnique({ where: { codigo: data.codigo } });
    if (existing) throw new ConflictException('El código de sucursal ya existe');
    return this.prisma.sucursal.create({ data });
  }

  async update(id: number, data: { codigo?: string; nombre?: string; direccion?: string; ciudad?: string; estado?: string; cp?: string; telefono?: string; email?: string; responsable?: string; activo?: boolean }) {
    await this.findOne(id);
    return this.prisma.sucursal.update({ where: { id }, data });
  }

  async findOne(id: number) {
    const suc = await this.prisma.sucursal.findUnique({ where: { id }, include: { _count: { select: { almacenes: true, usuarios: true } } } });
    if (!suc) throw new NotFoundException('Sucursal no encontrada');
    return suc;
  }
}
