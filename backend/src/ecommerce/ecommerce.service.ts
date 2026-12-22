import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';

@Injectable()
export class EcommerceService {
  private readonly logger = new Logger(EcommerceService.name);

  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
  ) {}

  // Antes: `almacenId: 1` hardcodeado en todo el módulo — asumía que el almacén con
  // ID 1 siempre era el de la tienda online, sin importar la sucursal/almacén real
  // configurados. Se resuelve dinámicamente: primero un almacén tipo PRINCIPAL
  // activo, si no existe cualquier almacén activo (ordenado por id, estable).
  private async getAlmacenTienda(): Promise<{ id: number; sucursalId: number }> {
    const almacen =
      (await this.prisma.almacen.findFirst({
        where: { activo: true, tipo: 'PRINCIPAL' },
        orderBy: { id: 'asc' },
        select: { id: true, sucursalId: true },
      })) ||
      (await this.prisma.almacen.findFirst({
        where: { activo: true },
        orderBy: { id: 'asc' },
        select: { id: true, sucursalId: true },
      }));

    if (!almacen) throw new BadRequestException('No hay ningún almacén activo configurado para la tienda en línea');
    return almacen;
  }

  // ==================== Catalogo Publico ====================

  async getPublicProducts(query: { search?: string; categoriaId?: number; page?: number; limit?: number }) {
    const almacen = await this.getAlmacenTienda();
    const where: any = { estatus: 'ACTIVO', precioMenudeo: { gt: 0 } };
    if (query.search) {
      where.OR = [
        { descripcionCorta: { contains: query.search, mode: 'insensitive' } },
        { codigoBarras: { contains: query.search } },
        { codigoInterno: { contains: query.search } },
      ];
    }
    if (query.categoriaId) where.categoriaId = +query.categoriaId;

    const [data, total] = await Promise.all([
      this.prisma.producto.findMany({
        where,
        skip: ((query.page || 1) - 1) * (query.limit || 20),
        take: query.limit || 20,
        select: {
          id: true, codigoInterno: true, codigoBarras: true, descripcionCorta: true,
          precioMenudeo: true, precioMayoreo: true, imagenUrl: true,
          categoria: { select: { nombre: true } },
          marca: { select: { nombre: true } },
          inventario: { select: { existenciaActual: true, almacenId: true }, where: { almacenId: almacen.id } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.producto.count({ where }),
    ]);
    return { data, total, page: query.page || 1 };
  }

  async getPublicProduct(id: number) {
    const almacen = await this.getAlmacenTienda();
    const p = await this.prisma.producto.findUnique({
      where: { id },
      select: {
        id: true, codigoInterno: true, codigoBarras: true, descripcionCorta: true, descripcionLarga: true,
        precioCompra: false, precioMenudeo: true, precioMayoreo: true,
        iva: true, imagenUrl: true, peso: true, volumen: true,
        categoria: { select: { nombre: true } },
        marca: { select: { nombre: true } },
        unidadMedida: { select: { abreviacion: true } },
        inventario: { select: { existenciaActual: true }, where: { almacenId: almacen.id } },
      },
    });
    if (!p) throw new NotFoundException('Producto no encontrado');
    return p;
  }

  async getPublicCategories() {
    return this.prisma.categoria.findMany({
      where: { activo: true },
      select: { id: true, nombre: true, codigo: true, _count: { select: { productos: true } } },
    });
  }

  // ==================== Checkout ====================

  async checkout(data: {
    clienteId?: number;
    nombre?: string;
    email?: string;
    telefono?: string;
    direccion?: string;
    items: { productoId: number; cantidad: number }[];
    notas?: string;
  }) {
    if (!data.items || data.items.length === 0) {
      throw new BadRequestException('El carrito esta vacio');
    }

    const almacen = await this.getAlmacenTienda();
    const productos = await this.prisma.producto.findMany({
      where: { id: { in: data.items.map((i) => i.productoId) } },
      include: { inventario: { where: { almacenId: almacen.id } } },
    });

    let subtotal = 0;
    let ivaTotal = 0;
    const detalles: any[] = [];

    for (const item of data.items) {
      const p = productos.find((x) => x.id === item.productoId);
      if (!p) throw new BadRequestException(`Producto ID ${item.productoId} no encontrado`);

      const stock = p.inventario[0]?.existenciaActual || 0;
      if (Number(stock) < item.cantidad) {
        throw new BadRequestException(`Stock insuficiente para ${p.descripcionCorta}. Disponible: ${stock}`);
      }

      const precio = Number(p.precioMenudeo);
      const iva = Number(p.iva) || 16;
      const lineTotal = precio * item.cantidad;
      const lineIva = (lineTotal * iva) / 100;

      subtotal += lineTotal;
      ivaTotal += lineIva;

      detalles.push({
        productoId: item.productoId,
        cantidad: item.cantidad,
        precioUnitario: precio,
      });
    }

    const total = subtotal + ivaTotal;

    const orden = await this.prisma.ordenEcommerce.create({
      data: {
        folio: `WEB-${Date.now().toString(36).toUpperCase()}`,
        clienteId: data.clienteId,
        clienteTemporal: data.nombre,
        email: data.email,
        telefono: data.telefono,
        direccion: data.direccion,
        subtotal,
        iva: ivaTotal,
        total,
        notas: data.notas,
        sucursalId: almacen.sucursalId,
        detalles: { create: detalles },
      },
      include: { detalles: true },
    });

    this.logger.log(`Orden ecommerce creada: ${orden.folio} - $${total}`);
    return orden;
  }

  async confirmarOrden(ordenId: number, userId: number) {
    const orden = await this.prisma.ordenEcommerce.findUnique({
      where: { id: ordenId },
      include: { detalles: true },
    });
    if (!orden) throw new NotFoundException('Orden no encontrada');
    if (orden.estatus !== 'PENDIENTE') throw new BadRequestException('Orden ya procesada');

    const almacen = await this.getAlmacenTienda();
    const folio = await this.generateFolio('VT');

    const venta = await this.prisma.venta.create({
      data: {
        folio,
        sucursalId: almacen.sucursalId,
        clienteId: orden.clienteId || undefined,
        usuarioId: userId,
        tipoVenta: 'CONTADO',
        subtotal: orden.subtotal,
        iva: orden.iva,
        total: orden.total,
        metodoPago: 'EFECTIVO' as any,
        detalles: {
          create: orden.detalles.map((d) => ({
            productoId: d.productoId,
            cantidad: d.cantidad,
            precioUnitario: d.precioUnitario,
            iva: 0,
            subtotal: Number(d.precioUnitario) * Number(d.cantidad),
            total: Number(d.precioUnitario) * Number(d.cantidad),
          })),
        },
      },
    } as any);

    await this.prisma.ordenEcommerce.update({
      where: { id: ordenId },
      data: { estatus: 'COMPLETADA', ventaId: venta.id },
    });

    this.logger.log(`Orden ${orden.folio} convertida a venta ${venta.folio}`);
    return { orden: orden.folio, venta: venta.folio, total: venta.total };
  }

  // ==================== Admin ====================

  async getOrdenes(query: { estatus?: string; page?: number; limit?: number }, tenantId?: number | null) {
    const where: any = {};
    if (query.estatus) where.estatus = query.estatus;
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    this.tenantScope.applyScope(where, sucursalIds);

    const [data, total] = await Promise.all([
      this.prisma.ordenEcommerce.findMany({
        where,
        skip: ((query.page || 1) - 1) * (query.limit || 20),
        take: query.limit || 20,
        include: {
          cliente: { select: { razonSocial: true } },
          venta: { select: { folio: true } },
          _count: { select: { detalles: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.ordenEcommerce.count({ where }),
    ]);
    return { data, total, page: query.page || 1 };
  }

  async getOrden(id: number, tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where: any = { id };
    this.tenantScope.applyScope(where, sucursalIds);

    const o = await this.prisma.ordenEcommerce.findFirst({
      where,
      include: {
        cliente: true,
        venta: { select: { folio: true, total: true } },
        detalles: { include: { producto: { select: { descripcionCorta: true, imagenUrl: true } } } },
      },
    });
    if (!o) throw new NotFoundException('Orden no encontrada');
    return o;
  }

  private async generateFolio(prefijo: string): Promise<string> {
    const year = new Date().getFullYear().toString();
    const month = (new Date().getMonth() + 1).toString().padStart(2, '0');
    const last = await this.prisma.venta.findFirst({
      where: { folio: { startsWith: `${prefijo}-${year}${month}-` } },
      orderBy: { id: 'desc' },
    });
    let consecutivo = 1;
    if (last) {
      const parts = last.folio.split('-');
      consecutivo = parseInt(parts[2], 10) + 1;
    }
    return `${prefijo}-${year}${month}-${consecutivo.toString().padStart(6, '0')}`;
  }
}
