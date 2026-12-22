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

    await this.validateClavesUnidad(dto.mercancias.map((m) => m.unidad || 'H87'));
    await this.validateClaveProdServ(dto.mercancias);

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

  // Valida las claves de unidad contra el catálogo SAT sembrado (cfdi_catalogos,
  // tipo CLAVE_UNIDAD). Es un subconjunto curado, no el catálogo oficial completo
  // (~1,600 claves) — ver docs/vault/Decisiones/ADR-005-catalogos-sat-y-tenant.md.
  private async validateClavesUnidad(unidades: string[]) {
    const unicas = [...new Set(unidades.map((u) => u.toUpperCase()))];
    const validas = await this.prisma.cfdiCatalogo.findMany({
      where: { tipo: 'CLAVE_UNIDAD', codigo: { in: unicas } },
      select: { codigo: true },
    });
    const validasSet = new Set(validas.map((v) => v.codigo));
    const invalidas = unicas.filter((u) => !validasSet.has(u));
    if (invalidas.length > 0) {
      throw new BadRequestException(
        `Clave(s) de unidad no reconocida(s): ${invalidas.join(', ')}. Consulta GET /cfdi/catalogos/CLAVE_UNIDAD para las claves disponibles.`,
      );
    }
  }

  // Solo valida mercancías ligadas a un producto del catálogo (productoId) — las
  // que solo traen descripción libre no tienen forma de verificarse. Requiere que
  // el producto tenga claveProdServ capturado (campo agregado en ADR-008); si no
  // lo tiene, rechaza con un mensaje que dice exactamente qué completar y dónde.
  private async validateClaveProdServ(mercancias: { productoId?: number; descripcion: string }[]) {
    const productoIds = [...new Set(mercancias.filter((m) => m.productoId).map((m) => m.productoId!))];
    if (productoIds.length === 0) return;

    const productos = await this.prisma.producto.findMany({
      where: { id: { in: productoIds } },
      select: { id: true, descripcionCorta: true, claveProdServ: true },
    });

    const sinClave = productos.filter((p) => !p.claveProdServ);
    if (sinClave.length > 0) {
      const detalle = sinClave.map((p) => `"${p.descripcionCorta}" (id ${p.id})`).join(', ');
      throw new BadRequestException(
        `${sinClave.length} producto(s) sin clave de producto/servicio SAT capturada: ${detalle}. ` +
        `Complétala en Productos > editar > "Clave prod/serv SAT" antes de generar la Carta Porte.`,
      );
    }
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
