import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { aColumna, c, hoy, p } from '../common/utils/fechas';
import { noEsDeOtraTienda } from '../sync/credito-compartido';
import { RegisterPaymentDto, AccountsReceivableFilterDto } from './dto/accounts-receivable.dto';

@Injectable()
export class AccountsReceivableService {
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
  ) {}

  // CuentaCobrar no tiene sucursalId propio — se filtra a través de la venta
  // relacionada (venta.sucursalId siempre existe, a diferencia de CxP, ver
  // docs/vault/Decisiones/ADR-006-aislamiento-multi-tenant.md).
  async findAll(query: AccountsReceivableFilterDto, tenantId?: number | null) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (query.clienteId) where.clienteId = query.clienteId;
    if (query.estatus) where.estatus = query.estatus;
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (sucursalIds !== null) where.venta = { sucursalId: { in: sucursalIds } };

    const [data, total] = await Promise.all([
      this.prisma.cuentaCobrar.findMany({
        where,
        skip,
        take: limit,
        include: {
          cliente: { select: { id: true, razonSocial: true, rfc: true } },
          venta: { select: { folio: true, total: true } },
          abonos: { orderBy: { createdAt: 'desc' } },
        },
        orderBy: [{ fechaVencimiento: 'asc' }],
      }),
      this.prisma.cuentaCobrar.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async registerPayment(dto: RegisterPaymentDto, userId: number) {
    // La cuenta de una tienda se cobra en la tienda; aquí la pisaría su siguiente subida.
    noEsDeOtraTienda(dto.cuentaId, 'el abono');
    return this.prisma.$transaction(async (tx) => {
      // Otro abono o una devolución a la misma cuenta espera aquí: sin el bloqueo los dos
      // leían el mismo saldo y el último en escribir borraba al otro (ADR-016).
      await tx.$queryRawUnsafe(`SELECT "id" FROM "cuentas_cobrar" WHERE "id" = $1 FOR UPDATE`, dto.cuentaId);
      const cuenta = await tx.cuentaCobrar.findUnique({
        where: { id: dto.cuentaId },
        include: { cliente: true },
      });

      if (!cuenta) throw new NotFoundException('Cuenta no encontrada');
      if (cuenta.estatus === 'PAGADA_TOTAL') throw new BadRequestException('Cuenta ya pagada');

      if (dto.monto > Number(cuenta.saldoPendiente)) {
        throw new BadRequestException('El pago excede el saldo pendiente');
      }

      await tx.cuentaCobrarAbono.create({
        data: {
          cuentaId: dto.cuentaId,
          // Día del negocio, no de UTC: después de las 18:00 caía en el día siguiente.
          fechaAbono: aColumna(hoy()),
          monto: dto.monto,
          metodoPago: dto.metodoPago as any,
          referencia: dto.referencia,
          usuarioId: userId,
          observaciones: dto.observaciones,
        },
      });

      const nuevoSaldo = p(c(cuenta.saldoPendiente) - c(dto.monto));
      const nuevoEstatus = nuevoSaldo <= 0 ? 'PAGADA_TOTAL' : 'PAGADA_PARCIAL';

      await tx.cuentaCobrar.update({
        where: { id: dto.cuentaId },
        data: {
          saldoPendiente: nuevoSaldo,
          estatus: nuevoEstatus,
        },
      });

      await tx.cliente.update({
        where: { id: cuenta.clienteId },
        data: { saldoActual: { decrement: dto.monto } },
      });

      return { message: 'Pago registrado', nuevoSaldo, estatus: nuevoEstatus };
    });
  }

  async getAgingReport() {
    const now = new Date();
    const cuentas = await this.prisma.cuentaCobrar.findMany({
      where: { estatus: { in: ['PENDIENTE', 'VENCIDA'] } },
      include: { cliente: { select: { id: true, razonSocial: true, codigo: true } } },
    });

    const aging = cuentas.map((c) => {
      const daysOverdue = Math.max(0, Math.floor((now.getTime() - c.fechaVencimiento.getTime()) / (1000 * 60 * 60 * 24)));
      const saldo = Number(c.saldoPendiente);

      let bucket: string;
      if (daysOverdue <= 0) bucket = 'POR_VENCER';
      else if (daysOverdue <= 30) bucket = '1_30';
      else if (daysOverdue <= 60) bucket = '31_60';
      else if (daysOverdue <= 90) bucket = '61_90';
      else bucket = 'MAS_90';

      return { ...c, daysOverdue, saldo, bucket };
    });

    return aging;
  }
}
