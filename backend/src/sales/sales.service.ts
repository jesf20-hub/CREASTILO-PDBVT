import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsGateway } from '../websockets/websockets.gateway';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { CreateSaleDto, CancelSaleDto } from './dto/sale.dto';
import { DetalleCreateInput, SalesQuery } from './interfaces/sale.types';

@Injectable()
export class SalesService {
  private readonly logger = new Logger(SalesService.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsGateway,
    private tenantScope: TenantScopeService,
  ) {}

  // tenantId: viene de req.user.tenantId (@CurrentUser('tenantId')) — null/undefined
  // para usuarios sin tenant asignado, que ven todo igual que antes de este cambio.
  // Ver docs/vault/Decisiones/ADR-006-aislamiento-multi-tenant.md
  async findAll(query: SalesQuery, tenantId?: number | null) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.estatus) where.estatus = query.estatus;
    if (query.clienteId) where.clienteId = Number(query.clienteId);
    if (query.sinCfdi === 'true') {
      where.cfdiComplemento = { none: {} };
    }
    if (query.fechaInicio || query.fechaFin) {
      where.createdAt = {};
      if (query.fechaInicio) where.createdAt.gte = new Date(query.fechaInicio);
      if (query.fechaFin) where.createdAt.lte = new Date(query.fechaFin + 'T23:59:59.999Z');
    }

    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    this.tenantScope.applyScope(where, sucursalIds);

    const [data, total] = await Promise.all([
      this.prisma.venta.findMany({
        where,
        skip,
        take: limit,
        include: {
          cliente: { select: { id: true, razonSocial: true, rfc: true } },
          vendedor: { select: { id: true, nombre: true, apellidos: true } },
          pagos: true,
          _count: { select: { detalles: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.venta.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: number, tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where: any = { id };
    this.tenantScope.applyScope(where, sucursalIds);

    const venta = await this.prisma.venta.findFirst({
      where,
      include: {
        cliente: true,
        vendedor: { select: { id: true, nombre: true, apellidos: true } },
        detalles: { include: { producto: { select: { id: true, descripcionCorta: true, codigoInterno: true } } } },
        pagos: true,
        cuentasCobrar: true,
      },
    });
    if (!venta) throw new NotFoundException('Venta no encontrada');
    return venta;
  }

  async create(dto: CreateSaleDto, userId: number) {
    const folio = await this.generateFolio('VT');

    return this.prisma.$transaction(async (tx) => {
      let subtotal = 0;
      let descuentoTotal = 0;
      let ivaTotal = 0;
      const detallesData: DetalleCreateInput[] = [];

      for (const item of dto.items) {
        const producto = await tx.producto.findUnique({ where: { id: item.productoId } });
        if (!producto) throw new NotFoundException(`Producto ${item.productoId} no encontrado`);

        const [inv] = await tx.$queryRawUnsafe<any[]>(
          `SELECT * FROM "inventario" WHERE "producto_id" = $1 AND "almacen_id" = $2 FOR UPDATE`,
          item.productoId, dto.sucursalId
        );
        if (!inv || Number(inv.existencia_actual) < item.cantidad) {
          throw new BadRequestException(`Stock insuficiente: ${producto.descripcionCorta}`);
        }

        let loteId: number | null = null;
        if (producto.aplicaLote) {
          const lote = await tx.$queryRawUnsafe<any[]>(
            `SELECT * FROM "producto_lotes" WHERE "producto_id" = $1 AND "almacen_id" = $2 AND "estatus" = 'DISPONIBLE' AND "cantidad_actual" > 0 ORDER BY "fecha_caducidad" ASC NULLS LAST LIMIT 1 FOR UPDATE`,
            item.productoId, dto.sucursalId
          );
          if (lote.length > 0) {
            loteId = lote[0].id;
            const loteCant = Number(lote[0].cantidad_actual);
            if (loteCant < item.cantidad) {
              throw new BadRequestException(`Stock insuficiente en lote para: ${producto.descripcionCorta}`);
            }
            await tx.$executeRawUnsafe(
              `UPDATE "producto_lotes" SET "cantidad_actual" = "cantidad_actual" - $1 WHERE "id" = $2`,
              item.cantidad, loteId
            );
          }
        }

        const ivaProd = Number(producto.iva) / 100;
        const itemSubtotal = item.precioUnitario * item.cantidad;
        const itemDescuento = item.descuento || 0;
        const itemIva = (itemSubtotal - itemDescuento) * ivaProd;

        subtotal += itemSubtotal;
        descuentoTotal += itemDescuento;
        ivaTotal += itemIva;

        const existAct = Number(inv.existencia_actual);

        detallesData.push({
          productoId: item.productoId,
          loteId,
          cantidad: item.cantidad,
          precioUnitario: item.precioUnitario,
          descuento: itemDescuento,
          iva: Number(producto.iva),
          subtotal: itemSubtotal - itemDescuento,
          total: itemSubtotal - itemDescuento + itemIva,
          costoUnitario: inv.ultimo_costo || 0,
          utilidad: (item.precioUnitario - Number(inv.ultimo_costo || 0)) * item.cantidad,
        });

        await tx.$executeRawUnsafe(
          `UPDATE "inventario" SET "existencia_actual" = "existencia_actual" - $1 WHERE "producto_id" = $2 AND "almacen_id" = $3`,
          item.cantidad, item.productoId, dto.sucursalId
        );

        await tx.movimientoInventario.create({
          data: {
            productoId: item.productoId,
            almacenId: dto.sucursalId,
            loteId,
            tipoMovimiento: 'SALIDA_VENTA',
            referenciaTipo: 'VENTA',
            cantidad: item.cantidad,
            costoUnitario: inv.ultimo_costo || 0,
            costoTotal: (Number(inv.ultimo_costo) || 0) * item.cantidad,
            existenciaAntes: existAct,
            existenciaDespues: existAct - item.cantidad,
            usuarioId: userId,
          },
        });
      }

      const total = subtotal - descuentoTotal + ivaTotal;

      const cashTotalPagos = dto.pagos.filter(p => p.metodoPago === 'EFECTIVO').reduce((s, p) => s + p.monto, 0);
      const nonCashTotalPagos = dto.pagos.filter(p => p.metodoPago !== 'EFECTIVO').reduce((s, p) => s + p.monto, 0);
      const cambioTotal = Math.max(0, cashTotalPagos - Math.max(0, total - nonCashTotalPagos));

      const venta = await tx.venta.create({
        data: {
          folio,
          sucursalId: dto.sucursalId,
          clienteId: dto.clienteId,
          usuarioId: userId,
          tipoVenta: dto.tipoVenta as any,
          subtotal: Math.round(subtotal * 100) / 100,
          descuento: Math.round(descuentoTotal * 100) / 100,
          iva: Math.round(ivaTotal * 100) / 100,
          total: Math.round(total * 100) / 100,
          metodoPago: dto.pagos.length === 1 ? dto.pagos[0].metodoPago as any : 'MIXTO',
          detalles: { create: detallesData },
          pagos: {
            create: dto.pagos.map((p, idx) => ({
              metodoPago: p.metodoPago as any,
              referencia: p.referencia,
              monto: p.monto,
              cambio: p.metodoPago === 'EFECTIVO' && idx === 0 ? cambioTotal : 0,
            })),
          },
        },
        include: {
          detalles: { include: { producto: true } },
          pagos: true,
          cliente: true,
        },
      });

      if (dto.tipoVenta === 'CREDITO' && dto.clienteId) {
        const cliente = await tx.cliente.findUnique({ where: { id: dto.clienteId } });
        if (!cliente) throw new NotFoundException('Cliente no encontrado');

        if (Number(cliente.saldoActual) + total > Number(cliente.limiteCredito)) {
          throw new BadRequestException('Límite de crédito excedido');
        }

        const fechaVenc = new Date();
        fechaVenc.setDate(fechaVenc.getDate() + cliente.diasCredito);

        await tx.cuentaCobrar.create({
          data: {
            ventaId: venta.id,
            clienteId: dto.clienteId,
            fechaVenta: new Date(),
            fechaVencimiento: fechaVenc,
            montoOriginal: Math.round(total * 100) / 100,
            saldoPendiente: Math.round(total * 100) / 100,
            diasCredito: cliente.diasCredito,
          },
        });

        await tx.cliente.update({
          where: { id: dto.clienteId },
          data: { saldoActual: { increment: total } },
        });
      }

      this.notifications.notifyNewSale({ folio: venta.folio, total: venta.total });

      return venta;
    });
  }

  async cancel(id: number, dto: CancelSaleDto, userId: number) {
    return this.prisma.$transaction(async (tx) => {
      const venta = await tx.venta.findUnique({
        where: { id },
        include: { detalles: true, cuentasCobrar: true },
      });

      if (!venta) throw new NotFoundException('Venta no encontrada');
      if (venta.estatus === 'CANCELADA') throw new BadRequestException('Venta ya cancelada');

      for (const detalle of venta.detalles) {
        const [inv] = await tx.$queryRawUnsafe<any[]>(
          `SELECT * FROM "inventario" WHERE "producto_id" = $1 AND "almacen_id" = $2 FOR UPDATE`,
          detalle.productoId, venta.sucursalId
        );
        const existAct = Number(inv?.existencia_actual || 0);

        if (detalle.loteId) {
          const [lote] = await tx.$queryRawUnsafe<any[]>(
            `SELECT * FROM "producto_lotes" WHERE "id" = $1 FOR UPDATE`,
            detalle.loteId
          );
          if (lote) {
            await tx.$executeRawUnsafe(
              `UPDATE "producto_lotes" SET "cantidad_actual" = "cantidad_actual" + $1 WHERE "id" = $2`,
              Number(detalle.cantidad), detalle.loteId
            );
          }
        }

        await tx.movimientoInventario.create({
          data: {
            productoId: detalle.productoId,
            almacenId: venta.sucursalId,
            loteId: detalle.loteId,
            tipoMovimiento: 'DEVOLUCION_VENTA',
            referenciaTipo: 'VENTA',
            referenciaId: id,
            cantidad: detalle.cantidad.toNumber(),
            costoUnitario: detalle.costoUnitario || 0,
            costoTotal: (detalle.costoUnitario?.toNumber() || 0) * detalle.cantidad.toNumber(),
            existenciaAntes: existAct,
            existenciaDespues: existAct + detalle.cantidad.toNumber(),
            usuarioId: userId,
            observaciones: `Cancelación venta ${venta.folio}`,
          },
        });

        await tx.$executeRawUnsafe(
          `UPDATE "inventario" SET "existencia_actual" = "existencia_actual" + $1 WHERE "producto_id" = $2 AND "almacen_id" = $3`,
          Number(detalle.cantidad), detalle.productoId, venta.sucursalId
        );
      }

      if (venta.tipoVenta === 'CREDITO') {
        for (const cc of venta.cuentasCobrar) {
          await tx.cuentaCobrar.update({
            where: { id: cc.id },
            data: { estatus: 'CANCELADA', saldoPendiente: 0 },
          });

          if (venta.clienteId) {
            await tx.cliente.update({
              where: { id: venta.clienteId },
              data: { saldoActual: { decrement: cc.saldoPendiente } },
            });
          }
        }
      }

      return tx.venta.update({
        where: { id },
        data: {
          estatus: 'CANCELADA',
          motivoCancelacion: dto.motivoCancelacion,
          canceladoPor: userId,
          fechaCancelacion: new Date(),
        },
      });
    });
  }

  private async generateFolio(prefijo: string): Promise<string> {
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
