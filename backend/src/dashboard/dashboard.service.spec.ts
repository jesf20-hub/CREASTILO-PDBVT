import { Test, TestingModule } from '@nestjs/testing';
import { DashboardService } from './dashboard.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';

// Regresión: el dashboard agregaba TODAS las ventas/inventario/CxC del sistema sin
// importar el tenant del usuario. Ver docs/vault/Decisiones/ADR-006-aislamiento-multi-tenant.md
describe('DashboardService — aislamiento por tenant', () => {
  let service: DashboardService;
  const mockPrisma = {
    venta: { aggregate: jest.fn(), count: jest.fn(), findMany: jest.fn() },
    inventario: {
      findMany: jest.fn(),
      count: jest.fn(),
      fields: { existenciaMinima: 'x', puntoReorden: 'y' },
    },
    cuentaCobrar: { aggregate: jest.fn() },
    cuentaPagar: { aggregate: jest.fn() },
    ventaDetalle: { groupBy: jest.fn(), aggregate: jest.fn() },
    merma: { groupBy: jest.fn().mockResolvedValue([]) },
    motivo: { findMany: jest.fn().mockResolvedValue([]) },
    productoLote: { count: jest.fn() },
    solicitudCompra: { count: jest.fn() },
    ordenCompra: { count: jest.fn() },
    tenantSucursal: { findMany: jest.fn() },
    almacen: { findMany: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DashboardService,
        TenantScopeService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<DashboardService>(DashboardService);

    mockPrisma.venta.aggregate.mockResolvedValue({ _sum: {}, _count: 0 });
    mockPrisma.venta.count.mockResolvedValue(0);
    mockPrisma.venta.findMany.mockResolvedValue([]);
    mockPrisma.inventario.findMany.mockResolvedValue([]);
    mockPrisma.inventario.count.mockResolvedValue(0);
    mockPrisma.cuentaCobrar.aggregate.mockResolvedValue({ _sum: {}, _count: 0 });
    mockPrisma.cuentaPagar.aggregate.mockResolvedValue({ _sum: {}, _count: 0 });
    mockPrisma.ventaDetalle.groupBy.mockResolvedValue([]);
    mockPrisma.ventaDetalle.aggregate.mockResolvedValue({ _sum: {} });
    mockPrisma.productoLote.count.mockResolvedValue(0);
    mockPrisma.solicitudCompra.count.mockResolvedValue(0);
    mockPrisma.ordenCompra.count.mockResolvedValue(0);
  });

  it('sin tenant: no agrega ningún filtro de sucursal/almacén', async () => {
    await service.getDashboard(null);

    const ventasWhere = mockPrisma.venta.aggregate.mock.calls[0][0].where;
    const invWhere = mockPrisma.inventario.findMany.mock.calls[0][0].where;
    expect(ventasWhere.sucursalId).toBeUndefined();
    expect(invWhere.almacenId).toBeUndefined();
    expect(mockPrisma.tenantSucursal.findMany).not.toHaveBeenCalled();
  });

  it('las ventas del día empiezan a la medianoche de la tienda (ADR-016)', async () => {
    const antes = process.env.TZ_NEGOCIO;
    process.env.TZ_NEGOCIO = 'America/Chihuahua';
    // 23:30 del 22 en la tienda; en UTC ya es 23.
    jest.useFakeTimers({ now: new Date('2026-12-23T05:30:00Z'), doNotFake: ['nextTick', 'setImmediate'] });
    try {
      await service.getDashboard(null);
      const [hoy, ayer, mes] = mockPrisma.venta.aggregate.mock.calls.map((c) => c[0].where.createdAt);
      expect(hoy.gte.toISOString()).toBe('2026-12-22T06:00:00.000Z');
      expect(ayer.gte.toISOString()).toBe('2026-12-21T06:00:00.000Z');
      expect(mes.gte.toISOString()).toBe('2026-12-01T06:00:00.000Z');
    } finally {
      jest.useRealTimers();
      if (antes === undefined) delete process.env.TZ_NEGOCIO;
      else process.env.TZ_NEGOCIO = antes;
    }
  });

  it('un lote vencido ya vacío no cuenta en la alerta (ADR-016)', async () => {
    await service.getDashboard(null);
    for (const [q] of mockPrisma.productoLote.count.mock.calls) expect(q.where.cantidadActual).toEqual({ gt: 0 });
  });

  it('con tenant: filtra ventas por sucursalId y inventario por almacenId', async () => {
    mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 1 }]);
    mockPrisma.almacen.findMany.mockResolvedValue([{ id: 10 }]);

    await service.getDashboard(7);

    const ventasWhere = mockPrisma.venta.aggregate.mock.calls[0][0].where;
    const invWhere = mockPrisma.inventario.findMany.mock.calls[0][0].where;
    expect(ventasWhere.sucursalId).toEqual({ in: [1] });
    expect(invWhere.almacenId).toEqual({ in: [10] });
  });

  // Antes CxP no se podía acotar (CuentaPagar sin sucursalId propio). Se resolvió
  // agregando la columna (ADR-007) y poblándola en los 3 puntos de creación
  // (compras, OCR, y — no aplica aquí — checkout de ecommerce es otro modelo).
  it('con tenant: filtra CxP por sucursalId igual que el resto', async () => {
    mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 1 }]);
    mockPrisma.almacen.findMany.mockResolvedValue([{ id: 10 }]);

    await service.getDashboard(7);

    const cxpWhere = mockPrisma.cuentaPagar.aggregate.mock.calls[0][0].where;
    expect(cxpWhere.sucursalId).toEqual({ in: [1] });
  });

  it('sin tenant: CxP tampoco se restringe', async () => {
    await service.getDashboard(null);

    const cxpWhere = mockPrisma.cuentaPagar.aggregate.mock.calls[0][0].where;
    expect(cxpWhere.sucursalId).toBeUndefined();
  });
});
