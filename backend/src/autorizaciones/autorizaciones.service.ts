import { Injectable, UnauthorizedException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { SupervisorService } from '../common/services/supervisor.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';

export interface AutorizacionesQuery {
  accion?: string;
  desde?: string;
  hasta?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class AutorizacionesService {
  constructor(
    private prisma: PrismaService,
    private supervisor: SupervisorService,
    private tenantScope: TenantScopeService,
  ) {}

  /** Reporte de autorizaciones: cancelaciones, retiros, ventas abajo del margen y crédito excedido. */
  async findAll(query: AutorizacionesQuery, tenantId?: number | null) {
    const page = Number(query.page) || 1;
    const limit = Math.min(Number(query.limit) || 50, 200);
    const where: any = {};
    if (query.accion) where.accion = query.accion;
    if (query.desde || query.hasta) {
      where.createdAt = {};
      if (query.desde) where.createdAt.gte = new Date(query.desde);
      if (query.hasta) where.createdAt.lte = new Date(query.hasta + 'T23:59:59.999Z');
    }
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    this.tenantScope.applyScope(where, sucursalIds);

    const usuario = { select: { id: true, nombre: true, apellidos: true, username: true } };
    const [data, total, porAccion] = await Promise.all([
      this.prisma.autorizacion.findMany({
        where,
        include: { solicitadoPor: usuario, autorizadoPor: usuario },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.autorizacion.count({ where }),
      this.prisma.autorizacion.groupBy({ by: ['accion'], where, _count: { _all: true }, _sum: { monto: true } }),
    ]);

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      resumen: porAccion.map((g) => ({ accion: g.accion, cantidad: g._count._all, monto: Number(g._sum.monto ?? 0) })),
    };
  }

  async estadoMiPin(usuarioId: number) {
    const u = await this.prisma.usuario.findUnique({ where: { id: usuarioId }, select: { pinSupervisor: true } });
    return { puedeAutorizar: await this.supervisor.puedeAutorizar(usuarioId), tienePin: !!u?.pinSupervisor };
  }

  /** El propio supervisor cambia su PIN; pide la contraseña para que nadie lo cambie desde una sesión abierta. */
  async cambiarMiPin(usuarioId: number, password: string, pin?: string) {
    const u = await this.prisma.usuario.findUnique({ where: { id: usuarioId }, select: { passwordHash: true } });
    if (!u || !(await bcrypt.compare(password, u.passwordHash))) throw new UnauthorizedException('Contraseña incorrecta');
    await this.supervisor.asignarPin(usuarioId, pin || null);
    return this.estadoMiPin(usuarioId);
  }

  /** Un administrador asigna o quita el PIN de otra persona. */
  async asignarPin(usuarioId: number, pin?: string) {
    const existe = await this.prisma.usuario.count({ where: { id: usuarioId } });
    if (!existe) throw new NotFoundException('Usuario no encontrado');
    await this.supervisor.asignarPin(usuarioId, pin || null);
    return this.estadoMiPin(usuarioId);
  }
}
