import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TenantService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    return this.prisma.tenant.findMany({
      include: { sucursales: { include: { sucursal: { select: { id: true, codigo: true, nombre: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: number) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
      include: { sucursales: { include: { sucursal: true } } },
    });
    if (!tenant) throw new NotFoundException('Tenant no encontrado');
    return tenant;
  }

  async create(data: { nombre: string; subdomain: string; config?: any }) {
    const existing = await this.prisma.tenant.findUnique({ where: { subdomain: data.subdomain } });
    if (existing) throw new ConflictException('El subdominio ya existe');
    return this.prisma.tenant.create({
      data: {
        nombre: data.nombre,
        subdomain: data.subdomain,
        config: data.config || {},
      },
    });
  }

  async update(id: number, data: { nombre?: string; subdomain?: string; activo?: boolean; config?: any }) {
    if (data.subdomain) {
      const existing = await this.prisma.tenant.findFirst({ where: { subdomain: data.subdomain, id: { not: id } } });
      if (existing) throw new ConflictException('El subdominio ya existe');
    }
    return this.prisma.tenant.update({ where: { id }, data });
  }

  async remove(id: number) {
    return this.prisma.tenant.delete({ where: { id } });
  }

  async addSucursal(tenantId: number, sucursalId: number) {
    return this.prisma.tenantSucursal.create({
      data: { tenantId, sucursalId },
    });
  }

  async removeSucursal(tenantId: number, sucursalId: number) {
    return this.prisma.tenantSucursal.deleteMany({
      where: { tenantId, sucursalId },
    });
  }

  async resolveTenant(subdomain: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { subdomain } });
    if (!tenant || !tenant.activo) throw new NotFoundException('Tenant no encontrado o inactivo');
    return tenant;
  }
}
