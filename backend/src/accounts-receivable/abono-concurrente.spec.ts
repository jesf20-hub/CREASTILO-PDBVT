import { AccountsReceivableService } from './accounts-receivable.service';

// Dos abonos (o un abono y una devolución) leían el mismo saldo; el último en escribir
// borraba al otro y la cuenta quedaba debiendo de más (ADR-016).
describe('abono a una cuenta por cobrar con otro movimiento al mismo tiempo', () => {
  const armar = (saldo: number) => {
    const tx: any = {
      $queryRawUnsafe: jest.fn().mockResolvedValue([{ id: 3 }]),
      cuentaCobrar: {
        findUnique: jest.fn().mockResolvedValue({ id: 3, clienteId: 8, saldoPendiente: saldo, estatus: 'PENDIENTE' }),
        update: jest.fn(),
      },
      cuentaCobrarAbono: { create: jest.fn() },
      cliente: { update: jest.fn() },
    };
    const service = new AccountsReceivableService({ $transaction: (fn: any) => fn(tx) } as any, {} as any);
    return { tx, service };
  };

  it('bloquea la cuenta antes de leer su saldo', async () => {
    const { tx, service } = armar(100);
    await service.registerPayment({ cuentaId: 3, monto: 40, metodoPago: 'EFECTIVO' } as any, 1);
    const [sql, id] = tx.$queryRawUnsafe.mock.calls[0];
    expect(sql).toMatch(/FROM "cuentas_cobrar" WHERE "id" = \$1 FOR UPDATE/);
    expect(id).toBe(3);
    expect(tx.$queryRawUnsafe.mock.invocationCallOrder[0]).toBeLessThan(tx.cuentaCobrar.findUnique.mock.invocationCallOrder[0]);
  });

  it('el saldo nuevo sale en centavos exactos', async () => {
    const { tx, service } = armar(100.3);
    const r = await service.registerPayment({ cuentaId: 3, monto: 100.1, metodoPago: 'EFECTIVO' } as any, 1);
    expect(r.nuevoSaldo).toBe(0.2);
    expect(tx.cuentaCobrar.update.mock.calls[0][0].data).toEqual({ saldoPendiente: 0.2, estatus: 'PAGADA_PARCIAL' });
  });
});
