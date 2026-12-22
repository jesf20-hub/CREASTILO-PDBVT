import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PromotionsService {
  constructor(private prisma: PrismaService) {}

  async findAll(query: { page?: number; limit?: number; activo?: string; tipo?: string; search?: string }) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.activo !== undefined) where.activo = query.activo === 'true';
    if (query.tipo) where.tipoPromocion = query.tipo;
    if (query.search) {
      where.OR = [
        { nombre: { contains: query.search, mode: 'insensitive' } },
        { codigo: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.promocion.findMany({
        where,
        skip,
        take: limit,
        include: {
          _count: { select: { productos: true, clientes: true, paquetes: true } },
        },
        orderBy: [{ prioridad: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.promocion.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: number) {
    const promo = await this.prisma.promocion.findUnique({
      where: { id },
      include: {
        productos: { include: { producto: { select: { id: true, descripcionCorta: true } } } },
        clientes: { include: { cliente: { select: { id: true, razonSocial: true } } } },
        paquetes: { include: { producto: { select: { id: true, descripcionCorta: true } } } },
      },
    });
    if (!promo) throw new NotFoundException('Promoción no encontrada');
    return promo;
  }

  async create(data: any) {
    const existing = await this.prisma.promocion.findUnique({ where: { codigo: data.codigo } });
    if (existing) throw new ConflictException('El código de promoción ya existe');

    return this.prisma.promocion.create({
      data: {
        codigo: data.codigo,
        nombre: data.nombre,
        descripcion: data.descripcion,
        tipoPromocion: data.tipoPromocion,
        valorDescuento: data.valorDescuento || 0,
        tipoDescuento: data.tipoDescuento || 'PORCENTAJE',
        cantidadMinima: data.cantidadMinima,
        montoMinimoCompra: data.montoMinimoCompra,
        aplicaTodosProductos: data.aplicaTodosProductos ?? true,
        aplicaTodosClientes: data.aplicaTodosClientes ?? true,
        prioridad: data.prioridad || 0,
        usoMaximoPorCliente: data.usoMaximoPorCliente,
        usoMaximoTotal: data.usoMaximoTotal,
        fechaInicio: new Date(data.fechaInicio),
        fechaFin: data.fechaFin ? new Date(data.fechaFin) : null,
        productos: data.productos?.length ? { create: data.productos.map((p: number) => ({ productoId: p })) } : undefined,
        clientes: data.clientes?.length ? { create: data.clientes.map((c: { clienteId: number; precioEspecial?: number; descuentoEspecial?: number }) => ({ clienteId: c.clienteId, precioEspecial: c.precioEspecial, descuentoEspecial: c.descuentoEspecial })) } : undefined,
        paquetes: data.paquetes?.length ? { create: data.paquetes.map((p: { productoId: number; cantidad: number }) => ({ productoId: p.productoId, cantidad: p.cantidad })) } : undefined,
      },
      include: {
        productos: { include: { producto: { select: { id: true, descripcionCorta: true } } } },
        clientes: { include: { cliente: { select: { id: true, razonSocial: true } } } },
      },
    });
  }

  async getActiveForProduct(productoId: number, clienteId?: number) {
    const now = new Date();
    return this.prisma.promocion.findMany({
      where: {
        activo: true,
        fechaInicio: { lte: now },
        OR: [
          { fechaFin: null },
          { fechaFin: { gte: now } },
        ],
        AND: {
          OR: [
            { aplicaTodosProductos: true },
            { productos: { some: { productoId } } },
          ],
        },
      },
      include: {
        paquetes: true,
        clientes: clienteId ? { where: { clienteId } } : false,
      },
      orderBy: { prioridad: 'desc' },
    });
  }

  async calcularDescuento(productoId: number, cantidad: number, clienteId?: number) {
    const promos = await this.getActiveForProduct(productoId, clienteId);

    if (promos.length === 0) return { descuento: 0, promocionAplicada: null };

    for (const promo of promos) {
      let descuentoAplicar = 0;

      if (promo.cantidadMinima && cantidad < Number(promo.cantidadMinima)) continue;
      if (promo.tipoPromocion === 'DESCUENTO_PORCENTAJE') {
        descuentoAplicar = Number(promo.valorDescuento);
        if (promo.tipoDescuento === 'MONTO') descuentoAplicar = Number(promo.valorDescuento);
      }
      if (promo.tipoPromocion === 'DESCUENTO_CLIENTE' && clienteId) {
        const clientePromo = promo.clientes?.[0];
        if (clientePromo) descuentoAplicar = Number(clientePromo.descuentoEspecial || promo.valorDescuento);
      }

      return { descuento: descuentoAplicar, promocionAplicada: promo.nombre };
    }

    return { descuento: 0, promocionAplicada: null };
  }

  async update(id: number, data: any) {
    await this.findOne(id);
    return this.prisma.promocion.update({
      where: { id },
      data: {
        nombre: data.nombre,
        descripcion: data.descripcion,
        tipoPromocion: data.tipoPromocion,
        valorDescuento: data.valorDescuento,
        tipoDescuento: data.tipoDescuento,
        cantidadMinima: data.cantidadMinima,
        montoMinimoCompra: data.montoMinimoCompra,
        aplicaTodosProductos: data.aplicaTodosProductos,
        aplicaTodosClientes: data.aplicaTodosClientes,
        prioridad: data.prioridad,
        usoMaximoPorCliente: data.usoMaximoPorCliente,
        usoMaximoTotal: data.usoMaximoTotal,
        fechaInicio: data.fechaInicio ? new Date(data.fechaInicio) : undefined,
        fechaFin: data.fechaFin ? new Date(data.fechaFin) : data.fechaFin === null ? null : undefined,
        activo: data.activo,
      },
      include: {
        productos: { include: { producto: { select: { id: true, descripcionCorta: true } } } },
        clientes: { include: { cliente: { select: { id: true, razonSocial: true } } } },
      },
    });
  }

  async remove(id: number) {
    await this.findOne(id);
    return this.prisma.promocion.delete({ where: { id } });
  }
}
