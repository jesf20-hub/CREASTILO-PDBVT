import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Resuelve a qué sucursales tiene acceso un usuario según su tenant.
 *
 * Filosofía igual al resto de las integraciones opcionales del proyecto (ver
 * docs/vault/Decisiones/ADR-001-integraciones-reales.md): si el usuario no tiene
 * tenantId asignado, NO se aplica ninguna restricción — se comporta exactamente
 * como antes de que existiera este mecanismo. La restricción solo entra en juego
 * para usuarios que sí pertenecen a un tenant.
 *
 * Ver docs/vault/Decisiones/ADR-006-aislamiento-multi-tenant.md para el diseño
 * completo y la lista de módulos que ya usan este servicio vs. los que faltan.
 */
@Injectable()
export class TenantScopeService {
  constructor(private prisma: PrismaService) {}

  /**
   * Devuelve el arreglo de sucursalId permitidos para el tenant, o `null` si no
   * hay que restringir nada (usuario sin tenant, o tenant sin sucursales asignadas
   * — en ese último caso se trata como "sin restricción" para no bloquear a un
   * tenant mal configurado; ver el ADR para la justificación).
   */
  async getSucursalIdsForTenant(tenantId: number | null | undefined): Promise<number[] | null> {
    if (!tenantId) return null;

    const links = await this.prisma.tenantSucursal.findMany({
      where: { tenantId },
      select: { sucursalId: true },
    });

    if (links.length === 0) return null;
    return links.map((l) => l.sucursalId);
  }

  /**
   * Igual que `getSucursalIdsForTenant`, pero resuelto a nivel almacén — para los
   * módulos (inventario, movimientos, lotes) cuyo scoping natural es `almacenId`,
   * no `sucursalId`. Un almacén pertenece a una sucursal (`Almacen.sucursalId`),
   * así que primero resuelve las sucursales del tenant y luego sus almacenes.
   */
  async getAlmacenIdsForTenant(tenantId: number | null | undefined): Promise<number[] | null> {
    const sucursalIds = await this.getSucursalIdsForTenant(tenantId);
    if (sucursalIds === null) return null;

    const almacenes = await this.prisma.almacen.findMany({
      where: { sucursalId: { in: sucursalIds } },
      select: { id: true },
    });

    if (almacenes.length === 0) return null;
    return almacenes.map((a) => a.id);
  }

  /**
   * Agrega el filtro de sucursal a un `where` de Prisma existente, en el campo
   * indicado (por defecto `sucursalId`). Si `sucursalIds` es `null`, no modifica
   * el `where`. Muta y devuelve el mismo objeto por conveniencia.
   */
  applyScope<T extends Record<string, any>>(where: T, sucursalIds: number[] | null, field = 'sucursalId'): T {
    if (sucursalIds === null) return where;
    where[field as keyof T] = { in: sucursalIds } as any;
    return where;
  }
}
