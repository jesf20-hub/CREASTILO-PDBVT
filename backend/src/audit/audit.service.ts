import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}

  async findAll(query: {
    page?: number;
    limit?: number;
    usuarioId?: number;
    accion?: string;
    recursoTipo?: string;
    fechaInicio?: string;
    fechaFin?: string;
  }) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 50;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.usuarioId) where.usuarioId = query.usuarioId;
    if (query.accion) where.accion = query.accion;
    if (query.recursoTipo) where.recursoTipo = query.recursoTipo;
    if (query.fechaInicio || query.fechaFin) {
      where.createdAt = {};
      if (query.fechaInicio) where.createdAt.gte = new Date(query.fechaInicio);
      if (query.fechaFin) where.createdAt.lte = new Date(query.fechaFin + 'T23:59:59.999Z');
    }

    const [data, total] = await Promise.all([
      this.prisma.auditorium.findMany({
        where,
        skip,
        take: limit,
        include: { usuario: { select: { id: true, username: true, nombre: true, apellidos: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.auditorium.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }
}
