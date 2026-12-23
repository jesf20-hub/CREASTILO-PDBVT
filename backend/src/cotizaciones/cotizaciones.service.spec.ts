import { Test, TestingModule } from '@nestjs/testing';
import { CotizacionesService } from './cotizaciones.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';

// La tasa 0 de los abarrotes exentos se volvía 16 con `item.iva || 16`.
describe('CotizacionesService — tasa de IVA del renglón', () => {
  let service: CotizacionesService;
  let prisma: any;

  const items = [
    { productoId: 1, cantidad: 2, precioUnitario: 50, iva: 0 },
    { productoId: 2, cantidad: 1, precioUnitario: 100, iva: 16 },
  ];

  beforeEach(async () => {
    prisma = {
      cotizacion: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue({ id: 7, estatus: 'ACTIVA' }),
        create: jest.fn(),
        update: jest.fn(),
      },
      cotizacionDetalle: { deleteMany: jest.fn() },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [CotizacionesService, TenantScopeService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(CotizacionesService);
  });

  it('al crear respeta la tasa 0', async () => {
    await service.create({ clienteId: 3, items }, 42);
    const data = prisma.cotizacion.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ subtotal: 200, iva: 16, total: 216 });
    expect(data.detalles.create[0]).toMatchObject({ iva: 0, total: 100 });
    expect(data.detalles.create[1]).toMatchObject({ iva: 16, total: 116 });
  });

  it('al editar respeta la tasa 0', async () => {
    await service.update(7, { items });
    const data = prisma.cotizacion.update.mock.calls[0][0].data;
    expect(data).toMatchObject({ subtotal: 200, iva: 16, total: 216 });
    expect(data.detalles.create[0]).toMatchObject({ iva: 0, total: 100 });
  });

  it('sin tasa en el renglón sigue usando 16', async () => {
    await service.create({ clienteId: 3, items: [{ productoId: 1, cantidad: 1, precioUnitario: 100 }] }, 42);
    expect(prisma.cotizacion.create.mock.calls[0][0].data).toMatchObject({ iva: 16, total: 116 });
  });
});
