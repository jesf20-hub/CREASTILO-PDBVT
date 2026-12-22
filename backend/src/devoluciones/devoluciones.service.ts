import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { almacenDeVenta, regresarDetalle } from '../sales/inventario-venta';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { aColumna, c, hoy, p } from '../common/utils/fechas';
import { InventarioLotesService } from '../common/services/inventario-lotes.service';
import { condicionDe, darDeBajaLoDevuelto } from './merma-devolucion';

@Injectable()
export class DevolucionesService {
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
    private lotes: InventarioLotesService,
  ) {}

  // Devolucion no tiene sucursalId propio — se filtra vía venta.sucursalId (siempre
  // presente, a diferencia de CxP; ver docs/vault/Decisiones/ADR-006-aislamiento-multi-tenant.md)
  async findAll(query: { page?: number; limit?: number; ventaId?: number; estatus?: string }, tenantId?: number | null) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.ventaId) where.ventaId = query.ventaId;
    if (query.estatus) where.estatus = query.estatus;
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (sucursalIds !== null) where.venta = { sucursalId: { in: sucursalIds } };

    const [data, total] = await Promise.all([
      this.prisma.devolucion.findMany({
        where, skip, take: limit,
        include: {
          venta: { select: { id: true, folio: true, total: true } },
          usuario: { select: { id: true, nombre: true, apellidos: true } },
          _count: { select: { detalles: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.devolucion.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: number, tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where: any = { id };
    if (sucursalIds !== null) where.venta = { sucursalId: { in: sucursalIds } };

    const d = await this.prisma.devolucion.findFirst({
      where,
      include: {
        venta: { include: { cliente: { select: { razonSocial: true } } } },
        usuario: { select: { id: true, nombre: true, apellidos: true } },
        detalles: { include: { producto: { select: { id: true, descripcionCorta: true } } } },
      },
    });
    if (!d) throw new NotFoundException('Devolución no encontrada');
    return d;
  }

  async create(dto: any, userId: number, tenantId?: number | null) {
    const venta = await this.prisma.venta.findUnique({ where: { id: dto.ventaId }, include: { detalles: true } });
    if (!venta) throw new NotFoundException('Venta no encontrada');
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (sucursalIds !== null && !sucursalIds.includes(venta.sucursalId)) throw new NotFoundException('Venta no encontrada');
    if (venta.estatus === 'CANCELADA') throw new BadRequestException('No se puede devolver una venta cancelada');
    if (!dto.items?.length) throw new BadRequestException('Indica qué productos se devuelven');

    // Lo ya devuelto de cada renglón: antes se podía devolver más de lo vendido.
    const previas = await this.prisma.devolucionDetalle.findMany({
      where: { ventaDetalle: { ventaId: venta.id }, devolucion: { estatus: { not: 'CANCELADA' } } },
      select: { ventaDetalleId: true, cantidad: true },
    });
    const devuelto = new Map<number, number>();
    for (const p of previas) devuelto.set(p.ventaDetalleId, (devuelto.get(p.ventaDetalleId) ?? 0) + Number(p.cantidad));

    const folio = await this.generateFolio();
    let subtotal = 0, ivaTotal = 0;

    const detallesData = (dto.items || []).filter((item: any) => Number(item.cantidad) > 0).map((item: any) => {
      const detalleVenta = venta.detalles.find((d) => d.id === item.ventaDetalleId);
      if (!detalleVenta) throw new NotFoundException(`Detalle de venta ${item.ventaDetalleId} no encontrado`);
      const cantidad = Number(item.cantidad);
      const libre = Number(detalleVenta.cantidad) - (devuelto.get(detalleVenta.id) ?? 0);
      if (cantidad > libre + 0.00001) throw new BadRequestException(`Solo se pueden devolver ${libre} del renglón ${detalleVenta.id}`);
      devuelto.set(detalleVenta.id, (devuelto.get(detalleVenta.id) ?? 0) + cantidad);
      const condicion = condicionDe(item);

      const itemSubtotal = cantidad * Number(detalleVenta.precioUnitario);
      const itemIva = itemSubtotal * (Number(detalleVenta.iva) / 100);
      subtotal += itemSubtotal;
      ivaTotal += itemIva;

      return {
        detalleVenta,
        condicion,
        motivoMermaId: condicion === 'MERMA' ? Number(item.motivoMermaId) : null,
        data: {
          ventaDetalleId: item.ventaDetalleId,
          productoId: detalleVenta.productoId,
          cantidad,
          precioUnitario: detalleVenta.precioUnitario,
          subtotal: itemSubtotal,
          iva: Number(detalleVenta.iva),
          total: itemSubtotal + itemIva,
          condicion,
        },
      };
    });
    if (!detallesData.length) throw new BadRequestException('Indica qué productos se devuelven');

    return this.prisma.$transaction(async (tx) => {
      const dev = await tx.devolucion.create({
        data: {
          folio,
          ventaId: dto.ventaId,
          usuarioId: userId,
          motivo: dto.motivo,
          tipoDevolucion: dto.tipoDevolucion || 'DEVOLUCION',
          fechaDevolucion: aColumna(hoy()),
          subtotal: Math.round(subtotal * 100) / 100,
          iva: Math.round(ivaTotal * 100) / 100,
          total: Math.round((subtotal + ivaTotal) * 100) / 100,
        },
      });

      // Antes se sumaba a la sucursal sin movimiento ni lote; ahora regresa al almacén de la
      // venta, a su lote, y un paquete regresa sus componentes (ADR-014). Lo que no se puede
      // revender se da de baja como merma en el mismo acto (Fase 5, ADR-015).
      const almacenId = almacenDeVenta(venta);
      for (const item of detallesData) {
        const det = await tx.devolucionDetalle.create({ data: { ...item.data, devolucionId: dev.id } });
        const nota = `Devolución ${dev.folio} de la venta ${venta.folio}`;
        const regresos = await regresarDetalle(tx, {
          detalle: item.detalleVenta, cantidad: Number(item.data.cantidad), almacenId, userId,
          referenciaTipo: 'DEVOLUCION', referenciaId: dev.id, observaciones: nota,
        });
        if (item.condicion === 'MERMA') {
          await darDeBajaLoDevuelto(tx, this.lotes, {
            regresos, almacenId, motivoMermaId: item.motivoMermaId!, usuarioId: userId,
            devolucionDetalleId: det.id, nota: `${nota}, no se puede revender`,
          });
        }
      }

      // Venta a crédito: la devolución baja primero lo que el cliente todavía debe de esa
      // venta; sólo lo que pase de ese saldo se le regresa. Antes no se tocaba la cuenta
      // por cobrar y el cliente seguía debiendo la mercancía devuelta (ADR-013).
      const total = c(dev.total);
      let aplicado = 0;
      if (venta.tipoVenta === 'CREDITO' && venta.clienteId) {
        const cuentas = await tx.cuentaCobrar.findMany({
          where: { ventaId: venta.id, saldoPendiente: { gt: 0 }, estatus: { notIn: ['CANCELADA', 'PAGADA_TOTAL'] } },
          orderBy: { id: 'asc' },
        });
        for (const cta of cuentas) {
          const baja = Math.min(c(cta.saldoPendiente), total - aplicado);
          if (baja <= 0) break;
          const nuevo = c(cta.saldoPendiente) - baja;
          await tx.cuentaCobrar.update({
            where: { id: cta.id },
            data: { saldoPendiente: p(nuevo), estatus: nuevo === 0 ? 'PAGADA_TOTAL' : 'PAGADA_PARCIAL' },
          });
          aplicado += baja;
        }
        if (aplicado > 0) {
          await tx.cliente.update({ where: { id: venta.clienteId }, data: { saldoActual: { decrement: p(aplicado) } } });
        }
      }
      return tx.devolucion.update({
        where: { id: dev.id },
        data: { aplicadoCredito: p(aplicado), reembolso: p(total - aplicado) },
        include: { detalles: true },
      });
    });
  }

  private async generateFolio(): Promise<string> {
    const anio = new Date().getFullYear().toString().slice(-2);
    const last = await this.prisma.devolucion.findFirst({
      where: { folio: { startsWith: `DEV-${anio}-` } },
      orderBy: { id: 'desc' },
    });
    let consecutivo = 1;
    if (last) {
      const parts = last.folio.split('-');
      consecutivo = parseInt(parts[2], 10) + 1;
    }
    return `DEV-${anio}-${consecutivo.toString().padStart(6, '0')}`;
  }
}
