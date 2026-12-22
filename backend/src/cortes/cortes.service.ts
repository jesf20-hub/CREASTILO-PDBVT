import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { AbrirCorteDto, CerrarCorteDto } from './dto/corte.dto';

@Injectable()
export class CortesService {
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
  ) {}

  async findAll(query: { page?: number; limit?: number; sucursalId?: number }, tenantId?: number | null) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where: any = {};
    if (query.sucursalId) {
      if (sucursalIds !== null && !sucursalIds.includes(Number(query.sucursalId))) {
        return { data: [], total: 0, page, limit, totalPages: 0 };
      }
      where.sucursalId = query.sucursalId;
    } else {
      this.tenantScope.applyScope(where, sucursalIds);
    }

    const [data, total] = await Promise.all([
      this.prisma.corteCaja.findMany({
        where,
        skip,
        take: limit,
        include: { sucursal: { select: { id: true, nombre: true } }, usuario: { select: { id: true, nombre: true, apellidos: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.corteCaja.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findCurrent(sucursalId: number, tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (sucursalIds !== null && !sucursalIds.includes(Number(sucursalId))) return null;

    return this.prisma.corteCaja.findFirst({
      where: { sucursalId, estatus: 'ABIERTO' },
      include: { sucursal: { select: { id: true, nombre: true } }, usuario: { select: { id: true, nombre: true, apellidos: true } } },
    });
  }

  async abrir(dto: AbrirCorteDto, userId: number) {
    const abierto = await this.prisma.corteCaja.findFirst({ where: { sucursalId: dto.sucursalId, estatus: 'ABIERTO' } });
    if (abierto) throw new BadRequestException('Ya hay un corte abierto en esta sucursal');

    return this.prisma.corteCaja.create({
      data: {
        sucursalId: dto.sucursalId,
        usuarioId: userId,
        montoInicial: dto.montoInicial,
        fechaApertura: new Date(),
        estatus: 'ABIERTO',
      },
      include: { sucursal: { select: { id: true, nombre: true } } },
    });
  }

  async cerrar(id: number, dto: CerrarCorteDto, userId: number) {
    const corte = await this.prisma.corteCaja.findUnique({ where: { id } });
    if (!corte) throw new NotFoundException('Corte no encontrado');
    if (corte.estatus !== 'ABIERTO') throw new BadRequestException('El corte no está abierto');

    const ventas = await this.prisma.venta.findMany({
      where: {
        sucursalId: corte.sucursalId,
        createdAt: { gte: corte.fechaApertura },
        estatus: { not: 'CANCELADA' },
      },
    });

    let montoEfectivo = 0;
    let montoTarjeta = 0;
    let montoTransferencia = 0;

    for (const v of ventas) {
      const pagos = await this.prisma.ventaPago.findMany({ where: { ventaId: v.id } });
      for (const p of pagos) {
        if (p.metodoPago === 'EFECTIVO') montoEfectivo += Number(p.monto);
        else if (p.metodoPago === 'TARJETA') montoTarjeta += Number(p.monto);
        else montoTransferencia += Number(p.monto);
      }
    }

    const montoTotalVentas = montoEfectivo + montoTarjeta + montoTransferencia;
    const montoEsperado = Number(corte.montoInicial) + montoTotalVentas;
    const diferencia = dto.montoReal - montoEsperado;

    return this.prisma.corteCaja.update({
      where: { id },
      data: {
        fechaCierre: new Date(),
        montoVentasEfectivo: montoEfectivo,
        montoVentasTarjeta: montoTarjeta,
        montoVentasTransferencia: montoTransferencia,
        montoTotalVentas,
        montoEsperado,
        montoReal: dto.montoReal,
        diferencia,
        estatus: 'CERRADO',
        observaciones: dto.observaciones,
      },
      include: { sucursal: { select: { id: true, nombre: true } }, usuario: { select: { id: true, nombre: true, apellidos: true } } },
    });
  }
}
