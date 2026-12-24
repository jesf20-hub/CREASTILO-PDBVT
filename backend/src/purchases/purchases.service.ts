import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { caducidadAlUnir, liberarNumeroDeLote } from '../common/services/inventario-lotes.service';
import { CreatePurchaseOrderDto, ReceivePurchaseDto } from './dto/purchase.dto';

@Injectable()
export class PurchasesService {
  private readonly logger = new Logger(PurchasesService.name);

  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
  ) {}

  async findAllOrders(query: { page?: number; limit?: number; estatus?: string; proveedorId?: number }, tenantId?: number | null) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.estatus) {
      // Recepciones pide "APROBADA,RECIBIDA_PARCIAL": una orden a medias sigue por recibir.
      const estatus = String(query.estatus).split(',').map((e) => e.trim()).filter(Boolean);
      where.estatus = estatus.length > 1 ? { in: estatus } : estatus[0];
    }
    if (query.proveedorId) where.proveedorId = query.proveedorId;
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    this.tenantScope.applyScope(where, sucursalIds);

    const [data, total] = await Promise.all([
      this.prisma.ordenCompra.findMany({
        where,
        skip,
        take: limit,
        include: {
          proveedor: { select: { id: true, razonSocial: true, rfc: true } },
          almacenDestino: { select: { id: true, nombre: true } },
          creadoPorUsr: { select: { id: true, nombre: true, apellidos: true } },
          _count: { select: { detalles: true, recepciones: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.ordenCompra.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOrder(id: number, tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where: any = { id };
    this.tenantScope.applyScope(where, sucursalIds);

    const order = await this.prisma.ordenCompra.findFirst({
      where,
      include: {
        proveedor: true,
        almacenDestino: true,
        creadoPorUsr: { select: { id: true, nombre: true, apellidos: true } },
        detalles: { include: { producto: true } },
        recepciones: { include: { detalles: { include: { producto: true } } } },
        facturas: true,
      },
    });
    if (!order) throw new NotFoundException('Orden no encontrada');
    return order;
  }

  async createOrder(dto: CreatePurchaseOrderDto, userId: number) {
    const folio = await this.generateFolio('OC');

    let subtotal = 0;
    let ivaTotal = 0;

    const detallesData = dto.items.map((item) => {
      const itemSubtotal = item.cantidad * item.costoUnitario;
      const tasa = item.iva ?? 16; // 0 es una tasa válida (abarrotes exentos)
      const itemIva = itemSubtotal * (tasa / 100);
      subtotal += itemSubtotal;
      ivaTotal += itemIva;

      return {
        productoId: item.productoId,
        cantidadOrdenada: item.cantidad,
        costoUnitario: item.costoUnitario,
        iva: tasa,
        subtotal: itemSubtotal,
        total: itemSubtotal + itemIva,
      };
    });

    return this.prisma.ordenCompra.create({
      data: {
        folio,
        sucursalId: dto.sucursalId,
        proveedorId: dto.proveedorId,
        almacenDestinoId: dto.almacenDestinoId,
        fechaOrden: new Date(),
        fechaEstimadaEntrega: dto.fechaEstimadaEntrega,
        estatus: 'PENDIENTE_APROBACION',
        condicionPago: dto.condicionPago,
        subtotal: Math.round(subtotal * 100) / 100,
        iva: Math.round(ivaTotal * 100) / 100,
        total: Math.round((subtotal + ivaTotal) * 100) / 100,
        creadoPor: userId,
        solicitudId: dto.solicitudId,
        detalles: { create: detallesData },
      },
      include: {
        detalles: { include: { producto: true } },
        proveedor: true,
      },
    });
  }

  async approveOrder(id: number, userId: number, tenantId?: number | null) {
    const orden = await this.findOrder(id, tenantId);

    return this.prisma.$transaction(async (tx) => {
      // El estado se revisa en el mismo UPDATE: una orden cancelada entre la
      // lectura y la escritura no revive (ADR-017).
      const { count } = await tx.ordenCompra.updateMany({
        where: { id, estatus: { in: ['BORRADOR', 'PENDIENTE_APROBACION'] } },
        data: { estatus: 'APROBADA', aprobadoPor: userId, fechaAprobacion: new Date() },
      });
      if (count === 0) throw new BadRequestException('La orden ya no está pendiente de aprobación');

      if (orden.solicitudId) {
        await tx.solicitudCompra.updateMany({
          where: { id: orden.solicitudId, estatus: 'PENDIENTE_APROBACION' },
          data: { estatus: 'APROBADA', aprobadoPor: userId, fechaAprobacion: new Date() },
        });
      }

      return tx.ordenCompra.findUnique({ where: { id } });
    });
  }

  async cancelOrder(id: number, motivoRecibido: string, userId: number, tenantId?: number | null) {
    const motivo = typeof motivoRecibido === 'string' ? motivoRecibido.trim() : '';
    if (!motivo) throw new BadRequestException('Escribe el motivo de la cancelación');
    const orden = await this.findOrder(id, tenantId);
    if (orden.estatus === 'CANCELADA') throw new BadRequestException('La orden ya está cancelada');
    if (orden.estatus === 'RECIBIDA_TOTAL') throw new BadRequestException('No se puede cancelar una orden totalmente recibida');

    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.ordenCompra.updateMany({
        where: { id, estatus: { notIn: ['CANCELADA', 'RECIBIDA_TOTAL'] } },
        data: { estatus: 'CANCELADA', motivoCancelacion: motivo },
      });
      if (count === 0) throw new BadRequestException('La orden cambió de estado y ya no se puede cancelar');

      if (orden.solicitudId) {
        // Bloquea la solicitud: si dos personas cancelan a la vez sus dos últimas
        // órdenes, la segunda cuenta después de que la primera confirme (ADR-017).
        await tx.$queryRaw`SELECT id FROM solicitudes_compra WHERE id = ${orden.solicitudId} FOR UPDATE`;
        const vivas = await tx.ordenCompra.count({
          where: { solicitudId: orden.solicitudId, estatus: { not: 'CANCELADA' } },
        });
        if (vivas === 0) {
          await tx.solicitudCompra.updateMany({
            where: { id: orden.solicitudId, estatus: 'PENDIENTE_APROBACION' },
            data: { estatus: 'RECHAZADA', motivoRechazo: motivo },
          });
        }
      }

      return tx.ordenCompra.findUnique({ where: { id } });
    });
  }

  async receive(dto: ReceivePurchaseDto, userId: number) {
    const orden = await this.prisma.ordenCompra.findUnique({
      where: { id: dto.ordenCompraId },
      include: { detalles: true },
    });

    if (!orden) throw new NotFoundException('Orden de compra no encontrada');
    if (orden.estatus === 'CANCELADA') throw new BadRequestException('Orden cancelada');

    return this.prisma.$transaction(async (tx) => {
      const folio = await this.generateFolio('REC');
      let subtotal = 0;
      let ivaTotal = 0;

      for (const item of dto.items) {
        const detalleOrden = orden.detalles.find((d) => d.productoId === item.productoId);
        if (!detalleOrden) throw new NotFoundException(`Producto ${item.productoId} no está en la orden`);

        if (item.cantidadRecibida > Number(detalleOrden.cantidadOrdenada) - Number(detalleOrden.cantidadRecibida)) {
          throw new BadRequestException(`Recepción excede cantidad pendiente del producto`);
        }

        const itemSubtotal = item.cantidadAceptada * item.costoUnitario;
        // La tasa es la del renglón de la orden: 0 en abarrotes exentos. Antes era 16 fija.
        const itemIva = itemSubtotal * (tasaIva(detalleOrden) / 100);
        subtotal += itemSubtotal;
        ivaTotal += itemIva;

        let loteId: number | null = null;
        if (item.loteNumero && item.cantidadAceptada > 0) {
          // Si el lote ya existe se le suma, a costo promedio. Antes la recepción fallaba
          // por el número repetido (Fase 6, ADR-016).
          const caducidad = item.loteFechaCaducidad ? new Date(item.loteFechaCaducidad) : null;
          // Un lote vacío con otra caducidad se archiva: lo vendido antes regresa a su fila.
          await liberarNumeroDeLote(tx, { productoId: item.productoId, almacenId: orden.almacenDestinoId, numeroLote: item.loteNumero }, caducidad);
          const llave = { productoId_almacenId_numeroLote: { productoId: item.productoId, almacenId: orden.almacenDestinoId, numeroLote: item.loteNumero } };
          const previo = await tx.productoLote.findUnique({ where: llave });
          const habia = Math.max(0, Number(previo?.cantidadActual ?? 0));
          const lote = await tx.productoLote.upsert({
            where: llave,
            create: {
              productoId: item.productoId,
              proveedorId: orden.proveedorId,
              almacenId: orden.almacenDestinoId,
              numeroLote: item.loteNumero,
              fechaIngreso: new Date(),
              fechaCaducidad: item.loteFechaCaducidad,
              cantidadInicial: item.cantidadAceptada,
              cantidadActual: item.cantidadAceptada,
              costoUnitario: item.costoUnitario,
            },
            update: {
              cantidadActual: { increment: item.cantidadAceptada },
              cantidadInicial: { increment: item.cantidadAceptada },
              costoUnitario: (habia * Number(previo?.costoUnitario ?? 0) + item.cantidadAceptada * item.costoUnitario) / (habia + item.cantidadAceptada),
              fechaCaducidad: caducidadAlUnir(previo && { cantidad: habia, fechaCaducidad: previo.fechaCaducidad }, caducidad),
              estatus: 'DISPONIBLE',
            },
          });
          loteId = lote.id;
        }

        await tx.movimientoInventario.create({
          data: {
            productoId: item.productoId,
            loteId,
            almacenId: orden.almacenDestinoId,
            tipoMovimiento: 'ENTRADA_COMPRA',
            referenciaTipo: 'COMPRA',
            referenciaId: dto.ordenCompraId,
            cantidad: item.cantidadAceptada,
            costoUnitario: item.costoUnitario,
            costoTotal: itemSubtotal,
            existenciaAntes: 0,
            existenciaDespues: item.cantidadAceptada,
            usuarioId: userId,
            observaciones: `Recepción OC ${orden.folio}`,
          },
        });

        await tx.inventario.upsert({
          where: {
            productoId_almacenId: { productoId: item.productoId, almacenId: orden.almacenDestinoId },
          },
          create: {
            productoId: item.productoId,
            almacenId: orden.almacenDestinoId,
            existenciaActual: item.cantidadAceptada,
            ultimoCosto: item.costoUnitario,
            costoPromedio: item.costoUnitario,
          },
          update: {
            existenciaActual: { increment: item.cantidadAceptada },
            ultimoCosto: item.costoUnitario,
          },
        });

        // El costo de este proveedor es el de lo último que se le recibió. Al actualizar no se
        // tocan `activo` ni `esPrincipal`: eso lo decide una persona.
        if (item.cantidadAceptada > 0 && item.costoUnitario > 0) {
          const llave = { productoId: item.productoId, proveedorId: orden.proveedorId };
          await tx.productoProveedor.upsert({
            where: { productoId_proveedorId: llave },
            create: { ...llave, ultimoCosto: item.costoUnitario, esPrincipal: false },
            update: { ultimoCosto: item.costoUnitario },
          });
        }

        await tx.ordenCompraDetalle.update({
          where: { id: detalleOrden.id },
          data: { cantidadRecibida: { increment: item.cantidadRecibida } },
        });
      }

      // Total sólo si ya llegó todo lo ordenado en cada renglón; si falta algo, sigue abierta
      // para recibir el resto. Antes contaba sólo esta recepción y una entrega a medias
      // cerraba la orden.
      const llegaAhora = new Map<number, number>();
      for (const item of dto.items) llegaAhora.set(item.productoId, (llegaAhora.get(item.productoId) ?? 0) + item.cantidadRecibida);
      const completa = orden.detalles.every(
        (d) => Number(d.cantidadRecibida) + (llegaAhora.get(d.productoId) ?? 0) >= Number(d.cantidadOrdenada),
      );
      const nuevaEstatus = completa ? 'RECIBIDA_TOTAL' : 'RECIBIDA_PARCIAL';

      await tx.ordenCompra.update({
        where: { id: dto.ordenCompraId },
        data: { estatus: nuevaEstatus },
      });

      const recepcion = await tx.recepcionCompra.create({
        data: {
          folio,
          ordenCompraId: dto.ordenCompraId,
          almacenId: orden.almacenDestinoId,
          proveedorId: orden.proveedorId,
          facturaProveedor: dto.facturaProveedor,
          facturaFecha: dto.facturaFecha,
          facturaMonto: dto.facturaMonto,
          subtotal: Math.round(subtotal * 100) / 100,
          iva: Math.round(ivaTotal * 100) / 100,
          total: Math.round((subtotal + ivaTotal) * 100) / 100,
          recibidoPor: userId,
          detalles: {
            create: dto.items.map((item) => {
              const tasa = tasaIva(orden.detalles.find((d) => d.productoId === item.productoId));
              const importe = item.cantidadAceptada * item.costoUnitario;
              return {
              productoId: item.productoId,
              cantidadRecibida: item.cantidadRecibida,
              cantidadAceptada: item.cantidadAceptada,
              cantidadRechazada: item.cantidadRechazada || 0,
              loteNumero: item.loteNumero,
              loteFechaCaducidad: item.loteFechaCaducidad,
              costoUnitario: item.costoUnitario,
              subtotal: importe,
              iva: tasa,
              total: Math.round(importe * (100 + tasa)) / 100,
              };
            }),
          },
        },
        include: { detalles: true },
      });

      if (dto.facturaProveedor) {
        // Antes: `cuentaPagar.create` usaba `recepcion.id` como facturaProveedorId
        // — apuntaba a la tabla equivocada (RecepcionCompra, no FacturaProveedor),
        // porque el resultado de la creación de abajo nunca se capturaba. Con IDs
        // que no coinciden habría fallado por FK; con IDs que sí coinciden por
        // coincidencia, habría vinculado la CxP a la factura de otra recepción.
        const factura = await tx.facturaProveedor.create({
          data: {
            folio: dto.facturaProveedor,
            proveedorId: orden.proveedorId,
            ordenCompraId: dto.ordenCompraId,
            recepcionId: recepcion.id,
            fechaFactura: dto.facturaFecha || new Date(),
            fechaVencimiento: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            subtotal: recepcion.subtotal,
            iva: recepcion.iva,
            total: recepcion.total,
            saldoPendiente: recepcion.total,
          },
        });

        await tx.cuentaPagar.create({
          data: {
            facturaProveedorId: factura.id,
            proveedorId: orden.proveedorId,
            sucursalId: orden.sucursalId,
            fechaFactura: dto.facturaFecha || new Date(),
            fechaVencimiento: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            montoOriginal: recepcion.total,
            saldoPendiente: recepcion.total,
            diasCredito: 30,
          },
        });
      }

      return recepcion;
    });
  }

  private async generateFolio(prefijo: string): Promise<string> {
    const anio = new Date().getFullYear().toString();
    const mes = (new Date().getMonth() + 1).toString().padStart(2, '0');
    const last = prefijo === 'OC'
      ? await (this.prisma.ordenCompra as any).findFirst({
          where: { folio: { startsWith: `${prefijo}-${anio}${mes}-` } },
          orderBy: { id: 'desc' },
        })
      : await (this.prisma.recepcionCompra as any).findFirst({
          where: { folio: { startsWith: `${prefijo}-${anio}${mes}-` } },
          orderBy: { id: 'desc' },
        });

    let consecutivo = 1;
    if (last) {
      const parts = (last as any).folio.split('-');
      consecutivo = parseInt(parts[2], 10) + 1;
    }

    return `${prefijo}-${anio}${mes}-${consecutivo.toString().padStart(6, '0')}`;
  }
}

/** Tasa de IVA de un renglón de la orden (16 si no la trae). */
function tasaIva(detalle?: { iva?: unknown } | null): number {
  return detalle?.iva != null ? Number(detalle.iva) : 16;
}
