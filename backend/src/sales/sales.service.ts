import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { almacenDeVenta, regresarDetalle } from './inventario-venta';
import { NotificationsGateway } from '../websockets/websockets.gateway';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { SupervisorService } from '../common/services/supervisor.service';
import { CreateSaleDto, CancelSaleDto } from './dto/sale.dto';
import { SalesQuery } from './interfaces/sale.types';
import { VentaEngineService } from './venta-engine.service';

@Injectable()
export class SalesService {
  private readonly logger = new Logger(SalesService.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsGateway,
    private tenantScope: TenantScopeService,
    private ventaEngine: VentaEngineService,
    private supervisor: SupervisorService,
  ) {}

  // tenantId: viene de req.user.tenantId (@CurrentUser('tenantId')) — null/undefined
  // para usuarios sin tenant asignado, que ven todo igual que antes de este cambio.
  // Ver docs/vault/Decisiones/ADR-006-aislamiento-multi-tenant.md
  async findAll(query: SalesQuery, tenantId?: number | null) {
    // Los query params llegan como texto; Prisma rechazaba take: "20" y el historial daba 500.
    const page = Number(query.page) || 1;
    const limit = Math.min(Number(query.limit) || 20, 200);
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
    const venta = await this.ventaEngine.registrar(dto, userId, folio);
    this.notifications.notifyNewSale({ folio: venta.folio, total: venta.total });
    return venta;
  }

  async cancel(id: number, dto: CancelSaleDto, userId: number) {
    const actual = await this.prisma.venta.findUnique({ where: { id }, select: { folio: true, total: true, estatus: true } });
    if (!actual) throw new NotFoundException('Venta no encontrada');
    if (actual.estatus === 'CANCELADA') throw new BadRequestException('Venta ya cancelada');

    let motivoTexto = dto.motivoCancelacion?.trim() || '';
    if (dto.motivoId) {
      const motivo = await this.prisma.motivo.findFirst({ where: { id: dto.motivoId, tipo: 'CANCELACION', activo: true } });
      if (!motivo) throw new BadRequestException('Motivo de cancelación no válido');
      motivoTexto = motivoTexto ? `${motivo.descripcion}: ${motivoTexto}` : motivo.descripcion;
    }
    if (!motivoTexto) throw new BadRequestException('Indica el motivo de la cancelación');

    const autorizadoPorId = await this.supervisor.aprobador(
      userId,
      dto.pinSupervisor,
      'CANCELAR_VENTA',
      `Cancelar la venta ${actual.folio} por $${Number(actual.total).toFixed(2)} necesita autorización`,
    );

    return this.prisma.$transaction(async (tx) => {
      const venta = await tx.venta.findUnique({
        where: { id },
        include: { detalles: true, cuentasCobrar: true },
      });

      if (!venta) throw new NotFoundException('Venta no encontrada');
      if (venta.estatus === 'CANCELADA') throw new BadRequestException('Venta ya cancelada');

      // Regresa al almacén del que salió (la camioneta en reparto); un paquete regresa sus componentes.
      // Lo ya devuelto regresó al inventario con su devolución: sólo falta el resto.
      const almacenId = almacenDeVenta(venta);
      const previas = await tx.devolucionDetalle.findMany({
        where: { ventaDetalle: { ventaId: id }, devolucion: { estatus: { not: 'CANCELADA' } } },
        select: { ventaDetalleId: true, cantidad: true },
      });
      const devuelto = new Map<number, number>();
      for (const p of previas) devuelto.set(p.ventaDetalleId, (devuelto.get(p.ventaDetalleId) ?? 0) + Number(p.cantidad));
      for (const detalle of venta.detalles) {
        await regresarDetalle(tx, {
          detalle, cantidad: Number(detalle.cantidad) - (devuelto.get(detalle.id) ?? 0), almacenId, userId,
          referenciaTipo: 'VENTA', referenciaId: id, observaciones: `Cancelación venta ${venta.folio}`,
        });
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

      await this.supervisor.registrar(
        {
          accion: 'CANCELAR_VENTA',
          solicitadoPorId: userId,
          autorizadoPorId,
          sucursalId: venta.sucursalId,
          monto: Number(venta.total),
          referenciaTipo: 'VENTA',
          referenciaId: id,
          detalle: `${venta.folio}: ${motivoTexto}`,
        },
        tx,
      );

      return tx.venta.update({
        where: { id },
        data: {
          estatus: 'CANCELADA',
          motivoCancelacion: motivoTexto,
          motivoCancelacionId: dto.motivoId ?? null,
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
