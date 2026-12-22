import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SolicitudesCompraService {
  constructor(private prisma: PrismaService) {}

  async findAll(query: { page?: number; limit?: number; estatus?: string }) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.estatus) where.estatus = query.estatus;

    const [data, total] = await Promise.all([
      this.prisma.solicitudCompra.findMany({
        where,
        skip,
        take: limit,
        include: {
          solicitante: { select: { id: true, nombre: true, apellidos: true } },
          proveedor: { select: { id: true, razonSocial: true } },
          almacenDestino: { select: { id: true, nombre: true } },
          _count: { select: { detalles: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.solicitudCompra.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: number) {
    const solicitud = await this.prisma.solicitudCompra.findUnique({
      where: { id },
      include: {
        solicitante: { select: { id: true, nombre: true, apellidos: true } },
        proveedor: { select: { id: true, razonSocial: true } },
        almacenDestino: { select: { id: true, nombre: true } },
        aprobadoPorUsr: { select: { id: true, nombre: true, apellidos: true } },
        detalles: { include: { producto: { select: { id: true, descripcionCorta: true, codigoInterno: true } } } },
      },
    });
    if (!solicitud) throw new NotFoundException('Solicitud no encontrada');
    return solicitud;
  }

  async create(data: any, userId: number) {
    const year = new Date().getFullYear();
    const count = await this.prisma.solicitudCompra.count({ where: { createdAt: { gte: new Date(year, 0, 1), lt: new Date(year + 1, 0, 1) } } });
    const folio = `SOL-${year}-${String(count + 1).padStart(4, '0')}`;

    return this.prisma.solicitudCompra.create({
      data: {
        folio,
        sucursalId: data.sucursalId || 1,
        solicitanteId: userId,
        proveedorId: data.proveedorId,
        almacenDestinoId: data.almacenDestinoId,
        fechaSolicitud: new Date(),
        fechaRequerida: data.fechaRequerida ? new Date(data.fechaRequerida) : null,
        prioridad: data.prioridad || 'NORMAL',
        observaciones: data.observaciones,
        detalles: {
          create: (data.items || []).map((item: any) => ({
            productoId: item.productoId,
            cantidadSolicitada: item.cantidadSolicitada,
            costoEstimado: item.costoEstimado || 0,
            observaciones: item.observaciones,
          })),
        },
      },
      include: {
        detalles: { include: { producto: { select: { id: true, descripcionCorta: true } } } },
        solicitante: { select: { id: true, nombre: true, apellidos: true } },
      },
    });
  }

  async approve(id: number, userId: number) {
    const solicitud = await this.findOne(id);
    if (solicitud.estatus !== 'PENDIENTE_APROBACION') throw new BadRequestException('Solicitud no está pendiente de aprobación');

    return this.prisma.solicitudCompra.update({
      where: { id },
      data: { estatus: 'APROBADA', aprobadoPor: userId, fechaAprobacion: new Date() },
    });
  }

  async reject(id: number, motivo: string) {
    await this.findOne(id);
    return this.prisma.solicitudCompra.update({
      where: { id },
      data: { estatus: 'RECHAZADA', motivoRechazo: motivo },
    });
  }

  async submit(id: number) {
    const solicitud = await this.findOne(id);
    if (solicitud.estatus !== 'BORRADOR') throw new BadRequestException('Solo solicitudes en borrador pueden enviarse');
    return this.prisma.solicitudCompra.update({
      where: { id },
      data: { estatus: 'PENDIENTE_APROBACION' },
    });
  }
}
