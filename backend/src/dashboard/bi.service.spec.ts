import { BiService } from './bi.service';

// El tablero ejecutivo contaba hoy, el mes y el año con el reloj del servidor. Ahora usa
// el día de la tienda (TZ_NEGOCIO), como el dashboard (ADR-016).
describe('BiService — día de la tienda', () => {
  let prisma: any;
  let service: BiService;
  const antes = process.env.TZ_NEGOCIO;

  beforeEach(() => {
    const agg = () => jest.fn().mockResolvedValue({ _sum: {}, _count: 0 });
    prisma = {
      venta: { aggregate: agg() },
      cliente: { count: jest.fn().mockResolvedValue(0) },
      producto: { count: jest.fn().mockResolvedValue(0) },
      inventario: { aggregate: agg(), findMany: jest.fn().mockResolvedValue([]), fields: { puntoReorden: 'x' } },
      cuentaCobrar: { aggregate: agg() },
      cuentaPagar: { aggregate: agg() },
      oportunidad: { aggregate: agg(), findMany: jest.fn().mockResolvedValue([]) },
      productoLote: { count: jest.fn().mockResolvedValue(0) },
      poliza: { count: jest.fn().mockResolvedValue(0) },
    };
    service = new BiService(prisma);
    process.env.TZ_NEGOCIO = 'America/Chihuahua';
    // 23:30 del 31 de diciembre en la tienda; en UTC ya es 1 de enero.
    jest.useFakeTimers({ now: new Date('2027-01-01T05:30:00Z'), doNotFake: ['nextTick', 'setImmediate'] });
  });

  afterEach(() => {
    jest.useRealTimers();
    if (antes === undefined) delete process.env.TZ_NEGOCIO;
    else process.env.TZ_NEGOCIO = antes;
  });

  it('hoy, el mes y el año empiezan a la medianoche de la tienda', async () => {
    await service.executiveDashboard();
    const [hoy, mes, ano] = prisma.venta.aggregate.mock.calls.map((c: any) => c[0].where.createdAt.gte.toISOString());
    expect(hoy).toBe('2026-12-31T06:00:00.000Z');
    expect(mes).toBe('2026-12-01T06:00:00.000Z');
    expect(ano).toBe('2026-01-01T06:00:00.000Z');
    expect(prisma.cliente.count.mock.calls[0][0].where.createdAt.gte.toISOString()).toBe('2026-12-01T06:00:00.000Z');
  });

  it('las tendencias van por mes de la tienda, sin huecos entre meses', async () => {
    const r = await service.trends('ventas', 2);
    const rangos = prisma.venta.aggregate.mock.calls.map((c: any) => {
      const f = c[0].where.createdAt;
      return [f.gte.toISOString(), f.lt.toISOString()];
    });
    expect(rangos).toEqual([
      ['2026-11-01T06:00:00.000Z', '2026-12-01T06:00:00.000Z'],
      ['2026-12-01T06:00:00.000Z', '2027-01-01T06:00:00.000Z'],
    ]);
    expect(r.data.map((d: any) => d.periodo)).toEqual(['2026-11', '2026-12']);
  });

  it('los lotes por caducar se cuentan hasta 30 días después del día de la tienda', async () => {
    await service.alertas();
    const where = prisma.productoLote.count.mock.calls[0][0].where;
    expect(where.fechaCaducidad.lte.toISOString()).toBe('2027-01-30T00:00:00.000Z');
    expect(where.cantidadActual).toEqual({ gt: 0 });
  });
});
