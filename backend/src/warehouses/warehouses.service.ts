import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class WarehousesService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    return this.prisma.almacen.findMany({
      where: { activo: true },
      include: {
        sucursal: { select: { id: true, nombre: true } },
        _count: { select: { inventario: true } },
      },
      orderBy: { nombre: 'asc' },
    });
  }

  async findOne(id: number) {
    const almacen = await this.prisma.almacen.findUnique({
      where: { id },
      include: {
        sucursal: true,
        responsable: { select: { id: true, nombre: true, apellidos: true } },
        inventario: {
          where: { existenciaActual: { gt: 0 } },
          include: { producto: { select: { id: true, descripcionCorta: true, codigoInterno: true } } },
          orderBy: { existenciaActual: 'desc' },
          take: 50,
        },
      },
    });
    if (!almacen) throw new NotFoundException('Almacén no encontrado');
    return almacen;
  }

  async create(data: { codigo: string; nombre: string; tipo?: string; sucursalId: number; direccion?: string; responsableId?: number }) {
    const existing = await this.prisma.almacen.findFirst({ where: { sucursalId: data.sucursalId, codigo: data.codigo } });
    if (existing) throw new ConflictException('El código de almacén ya existe en esta sucursal');
    return this.prisma.almacen.create({ data, include: { sucursal: { select: { id: true, nombre: true } } } });
  }

  async update(id: number, data: { codigo?: string; nombre?: string; tipo?: string; direccion?: string; responsableId?: number; activo?: boolean }) {
    await this.findOne(id);
    return this.prisma.almacen.update({ where: { id }, data, include: { sucursal: { select: { id: true, nombre: true } } } });
  }
}
