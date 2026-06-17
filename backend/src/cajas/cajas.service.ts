import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CajasService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    return this.prisma.caja.findMany({
      where: { activo: true },
      include: { sucursal: { select: { nombre: true } } },
      orderBy: { codigo: 'asc' },
    });
  }

  async findOne(id: number) {
    const c = await this.prisma.caja.findUnique({ where: { id }, include: { sucursal: true } });
    if (!c) throw new NotFoundException('Caja no encontrada');
    return c;
  }

  async create(data: any) {
    return this.prisma.caja.create({ data });
  }

  async update(id: number, data: any) {
    return this.prisma.caja.update({ where: { id }, data });
  }

  async deactivate(id: number) {
    return this.prisma.caja.update({ where: { id }, data: { activo: false } });
  }
}
