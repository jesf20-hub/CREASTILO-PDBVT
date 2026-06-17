import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCartaPorteDto } from './dto/carta-porte.dto';

@Injectable()
export class CartaPorteService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateCartaPorteDto) {
    const cfdi = await this.prisma.cfdiComplemento.findUnique({ where: { id: dto.cfdiId } });
    if (!cfdi) throw new NotFoundException('CFDI no encontrado');

    const existing = await this.prisma.cartaPorte.findUnique({ where: { cfdiId: dto.cfdiId } });
    if (existing) throw new BadRequestException('Este CFDI ya tiene Carta Porte');

    return this.prisma.cartaPorte.create({
      data: {
        cfdiId: dto.cfdiId,
        version: dto.version || '3.0',
        ubicaciones: {
          create: dto.ubicaciones.map((u) => ({
            tipoUbicacion: u.tipoUbicacion,
            rfcremite: u.rfcremite,
            nombreRemite: u.nombreRemite,
            calle: u.calle,
            colonia: u.colonia,
            municipio: u.municipio,
            estado: u.estado,
            cp: u.cp,
            fechaHoraSalida: u.fechaHoraSalida ? new Date(u.fechaHoraSalida) : null,
            fechaHoraLlegada: u.fechaHoraLlegada ? new Date(u.fechaHoraLlegada) : null,
            distanciaRecorrida: u.distanciaRecorrida || 0,
          })),
        },
        mercancias: {
          create: dto.mercancias.map((m) => ({
            productoId: m.productoId,
            descripcion: m.descripcion,
            cantidad: m.cantidad,
            unidad: m.unidad || 'H87',
            pesoKg: m.pesoKg || 0,
            valorMercancia: m.valorMercancia || 0,
          })),
        },
        vehiculo: dto.vehiculo
          ? {
              create: {
                placa: dto.vehiculo.placa,
                rfcTransportista: dto.vehiculo.rfcTransportista,
                nombreTransportista: dto.vehiculo.nombreTransportista,
                rfcConductor: dto.vehiculo.rfcConductor,
                nombreConductor: dto.vehiculo.nombreConductor,
              },
            }
          : undefined,
      },
      include: { ubicaciones: true, mercancias: true, vehiculo: true },
    });
  }

  async findByCfdi(cfdiId: number) {
    return this.prisma.cartaPorte.findUnique({
      where: { cfdiId },
      include: { ubicaciones: true, mercancias: true, vehiculo: true, cfdi: { select: { uuid: true, ventaId: true } } },
    });
  }

  async findAll(page = 1, limit = 20) {
    const [data, total] = await Promise.all([
      this.prisma.cartaPorte.findMany({
        skip: (+page - 1) * +limit,
        take: +limit,
        orderBy: { createdAt: 'desc' },
        include: {
          cfdi: { select: { uuid: true, ventaId: true } },
          vehiculo: { select: { placa: true } },
          _count: { select: { mercancias: true } },
        },
      }),
      this.prisma.cartaPorte.count(),
    ]);
    return { data, total, page, limit, totalPages: Math.ceil(total / +limit) };
  }
}
