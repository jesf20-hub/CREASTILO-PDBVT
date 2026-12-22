import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';

@Injectable()
export class CajasService {
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
  ) {}

  async findAll(tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where: any = { activo: true };
    this.tenantScope.applyScope(where, sucursalIds);

    return this.prisma.caja.findMany({
      where,
      include: { sucursal: { select: { nombre: true } } },
      orderBy: { codigo: 'asc' },
    });
  }

  async findOne(id: number, tenantId?: number | null) {
    const sucursalIds = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where: any = { id };
    this.tenantScope.applyScope(where, sucursalIds);

    const c = await this.prisma.caja.findFirst({ where, include: { sucursal: true } });
    if (!c) throw new NotFoundException('Caja no encontrada');
    return c;
  }

  async create(data: any) {
    return this.prisma.caja.create({ data });
  }

  async update(id: number, data: any) {
    return this.prisma.caja.update({ where: { id }, data });
  }

  async deactivate(id: number) {
    return this.prisma.caja.update({ where: { id }, data: { activo: false } });
  }
}
