import { Test, TestingModule } from '@nestjs/testing';
import { AccountsPayableService } from './accounts-payable.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';

// CxP quedó sin acotar en la primera ronda de aislamiento multi-tenant (ADR-006)
// porque CuentaPagar no tenía sucursalId propio. Se resolvió agregando la columna
// (ADR-007) — estos tests cubren que el filtro ya se aplica igual que el resto.
describe('AccountsPayableService — aislamiento por tenant', () => {
  let service: AccountsPayableService;
  const mockPrisma = {
    cuentaPagar: { findMany: jest.fn(), count: jest.fn() },
    tenantSucursal: { findMany: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AccountsPayableService,
        TenantScopeService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<AccountsPayableService>(AccountsPayableService);
    mockPrisma.cuentaPagar.findMany.mockResolvedValue([]);
    mockPrisma.cuentaPagar.count.mockResolvedValue(0);
  });

  it('sin tenant no restringe', async () => {
    await service.findAll({}, null);
    const where = mockPrisma.cuentaPagar.findMany.mock.calls[0][0].where;
    expect(where.sucursalId).toBeUndefined();
  });

  it('con tenant filtra por las sucursales del tenant', async () => {
    mockPrisma.tenantSucursal.findMany.mockResolvedValue([{ sucursalId: 3 }]);
    await service.findAll({}, 9);
    const where = mockPrisma.cuentaPagar.findMany.mock.calls[0][0].where;
    expect(where.sucursalId).toEqual({ in: [3] });
  });
});
