import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { CreatePedidoDto } from './dto/pedido.dto';
import { VisitasService } from '../visitas/visitas.service';
import { InventarioLotesService } from '../common/services/inventario-lotes.service';
import { almacenDeLaSucursal } from '../sales/venta-engine.service';

@Injectable()
export class PedidosService {
  private readonly logger = new Logger(PedidosService.name);

  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
    private visitas: VisitasService,
    private lotes: InventarioLotesService,
  ) {}

  async findAll(query: { page?: number; limit?: number; estatus?: string; vendedorId?: number; clienteId?: number }, tenantId?: number | null) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.estatus) where.estatus = query.estatus;
    if (query.vendedorId) where.vendedorId = Number(query.vendedorId);
    if (query.clienteId) where.clienteId = Number(query.clienteId);
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    this.tenantScope.applyScope(where, sucursalIds);

    const [data, total] = await Promise.all([
      this.prisma.pedido.findMany({
        where,
        skip,
        take: limit,
        include: {
          cliente: { select: { id: true, razonSocial: true, nombreComercial: true, codigo: true } },
          vendedor: { select: { id: true, nombre: true, apellidos: true } },
          sucursal: { select: { id: true, nombre: true } },
          detalles: { include: { producto: { select: { id: true, descripcionCorta: true, codigoInterno: true } } } },
        },
        orderBy: { fechaPedido: 'desc' },
      }),
      this.prisma.pedido.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: number, tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where: any = { id };
    this.tenantScope.applyScope(where, sucursalIds);

    const pedido = await this.prisma.pedido.findFirst({
      where,
      include: {
        cliente: true,
        vendedor: { select: { id: true, nombre: true, apellidos: true } },
        sucursal: { select: { id: true, nombre: true } },
        detalles: { include: { producto: { select: { id: true, descripcionCorta: true, codigoInterno: true, precioMayoreo: true } } } },
      },
    });
    if (!pedido) throw new NotFoundException('Pedido no encontrado');
    return pedido;
  }

  async create(dto: CreatePedidoDto) {
    const folio = await this.generateFolio();

    return this.prisma.$transaction(async (tx) => {
      let subtotal = 0;
      let ivaTotal = 0;
      const detallesData: any[] = [];

      for (const item of dto.detalles) {
        const producto = await tx.producto.findUnique({ where: { id: item.productoId } });
        if (!producto) throw new NotFoundException(`Producto ${item.productoId} no encontrado`);

        const itemSubtotal = item.precioUnitario * item.cantidad;
        const ivaProd = Number(producto.iva) / 100;
        const itemIva = itemSubtotal * ivaProd;

        subtotal += itemSubtotal;
        ivaTotal += itemIva;

        detallesData.push({
          productoId: item.productoId,
          cantidad: item.cantidad,
          precioUnitario: item.precioUnitario,
          subtotal: itemSubtotal,
        });
      }

      const total = subtotal + ivaTotal;

      const pedido = await tx.pedido.create({
        data: {
          folio,
          clienteId: dto.clienteId,
          vendedorId: dto.vendedorId,
          sucursalId: dto.sucursalId,
          fechaEntrega: dto.fechaEntrega ? new Date(dto.fechaEntrega) : null,
          direccionEntrega: dto.direccionEntrega,
          observaciones: dto.observaciones,
          latitud: dto.latitud,
          longitud: dto.longitud,
          subtotal: Math.round(subtotal * 100) / 100,
          iva: Math.round(ivaTotal * 100) / 100,
          total: Math.round(total * 100) / 100,
          detalles: { create: detallesData },
        },
        include: {
          cliente: { select: { id: true, razonSocial: true, nombreComercial: true } },
          vendedor: { select: { id: true, nombre: true, apellidos: true } },
          detalles: { include: { producto: { select: { id: true, descripcionCorta: true } } } },
        },
      });

      // La visita de hoy a este cliente terminó en pedido (reporte de efectividad).
      await this.visitas.registrarPedido(tx, dto.clienteId, dto.vendedorId, pedido.id);

      return pedido;
    });
  }

  async convertirAVenta(id: number, userId: number) {
    const pedido = await this.findOne(id);

    if (pedido.estatus === 'CONVERTIDO') {
      throw new BadRequestException('Este pedido ya fue convertido a venta');
    }
    if (pedido.estatus === 'CANCELADO') {
      throw new BadRequestException('No se puede convertir un pedido cancelado');
    }
    // Un pedido que ya salió en una ruta se vende en cada entrega, por lo que de verdad se entregó.
    if (pedido.detalles.some((d) => Number(d.cantidadEntregada) > 0 || Number(d.cantidadEnTransito) > 0)) {
      throw new BadRequestException('Este pedido se surte por ruta de reparto: la venta se hace al entregar');
    }

    return this.prisma.$transaction(async (tx) => {
      const ventaFolio = await this.generateVentaFolio();
      // Sale del almacén de la sucursal, no del que tiene su mismo id (ADR-014).
      const almacenId = await almacenDeLaSucursal(tx, pedido.sucursalId);

      // Los importes sólo dependen del precio y la tasa; el costo sale de los lotes.
      const renglones: { productoId: number; cantidad: number; precio: number; tasa: number }[] = [];
      let subtotal = 0;
      let ivaTotal = 0;
      for (const det of pedido.detalles) {
        const producto = await tx.producto.findUnique({ where: { id: det.productoId } });
        if (!producto) continue;
        const r = { productoId: det.productoId, cantidad: Number(det.cantidad), precio: Number(det.precioUnitario), tasa: Number(producto.iva) };
        renglones.push(r);
        subtotal += r.precio * r.cantidad;
        ivaTotal += r.precio * r.cantidad * (r.tasa / 100);
      }

      const total = subtotal + ivaTotal;

      const venta = await tx.venta.create({
        data: {
          folio: ventaFolio,
          sucursalId: pedido.sucursalId,
          // De dónde salió: cancelar y devolver regresan ahí (ADR-014).
          almacenId,
          clienteId: pedido.clienteId,
          usuarioId: userId,
          tipoVenta: 'CONTADO',
          subtotal: Math.round(subtotal * 100) / 100,
          iva: Math.round(ivaTotal * 100) / 100,
          total: Math.round(total * 100) / 100,
          metodoPago: 'EFECTIVO',
          pagos: {
            create: {
              metodoPago: 'EFECTIVO',
              monto: Math.round(total * 100) / 100,
            },
          },
        },
      });

      // Antes bajaba la existencia con SQL directo y los lotes se quedaban igual. Ahora sale
      // por PEPS, como la caja, con un renglón de venta por lote para cancelar y devolver.
      const detalles: Prisma.VentaDetalleCreateManyInput[] = [];
      for (const r of renglones) {
        const porciones = await this.lotes.salida(tx, {
          productoId: r.productoId, almacenId, cantidad: r.cantidad, tipo: 'SALIDA_VENTA',
          referenciaTipo: 'VENTA', referenciaId: venta.id, usuarioId: userId, observaciones: `Pedido ${pedido.folio}`,
        });
        for (const q of porciones) {
          const importe = r.precio * q.cantidad;
          const iva = importe * (r.tasa / 100);
          detalles.push({
            ventaId: venta.id, productoId: r.productoId, loteId: q.loteId, cantidad: q.cantidad,
            precioUnitario: r.precio, descuento: 0, iva: r.tasa, subtotal: importe, total: importe + iva,
            costoUnitario: q.costo, utilidad: importe - q.costo * q.cantidad,
          });
        }
      }
      await tx.ventaDetalle.createMany({ data: detalles });

      await tx.pedido.update({
        where: { id },
        data: { estatus: 'CONVERTIDO', ventaId: venta.id },
      });

      return { pedido: { id: pedido.id, folio: pedido.folio }, venta: { id: venta.id, folio: venta.folio, total: venta.total } };
    });
  }

  async getRuta(vendedorId: number) {
    const pedidos = await this.prisma.pedido.findMany({
      where: {
        vendedorId,
        estatus: { in: ['PENDIENTE', 'EN_RUTA'] },
      },
      include: {
        cliente: { select: { id: true, razonSocial: true, nombreComercial: true, codigo: true, direccion: true, latitud: true, longitud: true, ruta: true, diaVisita: true } },
        detalles: { include: { producto: { select: { id: true, descripcionCorta: true, codigoInterno: true } } } },
        sucursal: { select: { id: true, nombre: true } },
      },
      orderBy: [{ fechaEntrega: 'asc' }, { createdAt: 'asc' }],
    });

    return pedidos;
  }

  private async generateFolio(): Promise<string> {
    const prefijo = 'PD';
    const anio = new Date().getFullYear().toString();
    const mes = (new Date().getMonth() + 1).toString().padStart(2, '0');

    const last = await this.prisma.pedido.findFirst({
      where: { folio: { startsWith: `${prefijo}-${anio}${mes}-` } },
      orderBy: { id: 'desc' },
    });

    let consecutivo = 1;
    if (last) {
      const parts = last.folio.split('-');
      consecutivo = parseInt(parts[2], 10) + 1;
    }

    return `${prefijo}-${anio}${mes}-${consecutivo.toString().padStart(6, '0')}`;
  }

  private async generateVentaFolio(): Promise<string> {
    const prefijo = 'VT';
    const anio = new Date().getFullYear().toString();
    const mes = (new Date().getMonth() + 1).toString().padStart(2, '0');

    const last = await this.prisma.venta.findFirst({
      where: { folio: { startsWith: `${prefijo}-${anio}${mes}-` } },
      orderBy: { id: 'desc' },
    });

    let consecutivo = 1;
    if (last) {
      const parts = last.folio.split('-');
      consecutivo = parseInt(parts[2], 10) + 1;
    }

    return `${prefijo}-${anio}${mes}-${consecutivo.toString().padStart(6, '0')}`;
  }
}
