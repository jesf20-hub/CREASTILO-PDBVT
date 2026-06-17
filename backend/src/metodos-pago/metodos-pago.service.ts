import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class MetodosPagoService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    return this.prisma.metodoPago.findMany({ orderBy: { nombre: 'asc' } });
  }

  async create(data: { codigo: string; nombre: string; requiereReferencia?: boolean }) {
    const existing = await this.prisma.metodoPago.findUnique({ where: { codigo: data.codigo } });
    if (existing) throw new ConflictException('El código ya existe');
    return this.prisma.metodoPago.create({ data });
  }

  async update(id: number, data: { codigo?: string; nombre?: string; requiereReferencia?: boolean; activo?: boolean }) {
    return this.prisma.metodoPago.update({ where: { id }, data });
  }
}
