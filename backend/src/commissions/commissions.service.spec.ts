import { Test, TestingModule } from '@nestjs/testing';
import { CommissionsService } from './commissions.service';
import { PrismaService } from '../prisma/prisma.service';

// Regresión: `venta.detalles.some(async (d) => ...)` siempre devolvía true porque un
// callback async retorna una Promise (truthy), sin esperar el resultado real — el
// filtro por categoría (aplicaCategoriaId) nunca excluía ninguna venta.
describe('CommissionsService — filtro por categoría', () => {
  let service: CommissionsService;
  const mockPrisma = {
    venta: { findMany: jest.fn() },
    comisionesConfig: { findMany: jest.fn() },
    comisionCalculada: { findFirst: jest.fn(), create: jest.fn() },
    producto: { findMany: jest.fn() },
  };

  const venta = (id: number, productoId: number) => ({
    id,
    usuarioId: 10,
    total: 1000,
    detalles: [{ productoId, utilidad: 100 }],
  });

  const configCategoria = {
    id: 1,
    vendedorId: 10,
    tipoCalculo: 'PORCENTAJE_VENTA',
    porcentajeComision: 5,
    aplicaCategoriaId: 99,
    montoMinimoVenta: null,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [CommissionsService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();
    service = module.get<CommissionsService>(CommissionsService);
  });

  it('NO calcula comisión si ningún producto de la venta pertenece a la categoría configurada', async () => {
    mockPrisma.venta.findMany.mockResolvedValue([venta(1, 501)]);
    mockPrisma.comisionesConfig.findMany.mockResolvedValue([configCategoria]);
    mockPrisma.producto.findMany.mockResolvedValue([{ id: 501, categoriaId: 7 }]); // categoría distinta a 99

    const result = await service.calculateCommissions('2026-01-01', '2026-01-31');

    expect(result.calculadas).toBe(0);
    expect(mockPrisma.comisionCalculada.create).not.toHaveBeenCalled();
  });

  it('SÍ calcula comisión cuando un producto de la venta pertenece a la categoría configurada', async () => {
    mockPrisma.venta.findMany.mockResolvedValue([venta(2, 502)]);
    mockPrisma.comisionesConfig.findMany.mockResolvedValue([configCategoria]);
    mockPrisma.producto.findMany.mockResolvedValue([{ id: 502, categoriaId: 99 }]); // coincide
    mockPrisma.comisionCalculada.findFirst.mockResolvedValue(null);
    mockPrisma.comisionCalculada.create.mockResolvedValue({});

    const result = await service.calculateCommissions('2026-01-01', '2026-01-31');

    expect(result.calculadas).toBe(1);
    expect(mockPrisma.comisionCalculada.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ ventaId: 2, vendedorId: 10 }) }),
    );
  });
});
