import { aplicarDevolucionACredito } from './credito-devolucion';

describe('devolución de una venta a crédito (ADR-013, ADR-016)', () => {
  const txCon = (cuentas: any[]): any => ({
    cuentaCobrar: { findMany: jest.fn().mockResolvedValue(cuentas), update: jest.fn() },
    cliente: { update: jest.fn() },
  });
  const credito = { id: 50, tipoVenta: 'CREDITO', clienteId: 8 };

  it('baja primero el saldo de las cuentas de la venta, en orden', async () => {
    const tx = txCon([{ id: 1, saldoPendiente: 30 }, { id: 2, saldoPendiente: 50 }]);
    await expect(aplicarDevolucionACredito(tx, credito, 6000)).resolves.toBe(6000);
    expect(tx.cuentaCobrar.update.mock.calls.map((x: any) => x[0])).toEqual([
      { where: { id: 1 }, data: { saldoPendiente: 0, estatus: 'PAGADA_TOTAL' } },
      { where: { id: 2 }, data: { saldoPendiente: 20, estatus: 'PAGADA_PARCIAL' } },
    ]);
    expect(tx.cliente.update).toHaveBeenCalledWith({ where: { id: 8 }, data: { saldoActual: { decrement: 60 } } });
  });

  it('si la devolución pasa del saldo, sólo aplica el saldo', async () => {
    const tx = txCon([{ id: 1, saldoPendiente: 25 }]);
    await expect(aplicarDevolucionACredito(tx, credito, 4000)).resolves.toBe(2500);
    expect(tx.cliente.update.mock.calls[0][0].data.saldoActual).toEqual({ decrement: 25 });
  });

  it('una venta de contado no toca cuentas ni cliente', async () => {
    const tx = txCon([]);
    await expect(aplicarDevolucionACredito(tx, { ...credito, tipoVenta: 'CONTADO' }, 4000)).resolves.toBe(0);
    expect(tx.cuentaCobrar.findMany).not.toHaveBeenCalled();
    expect(tx.cliente.update).not.toHaveBeenCalled();
  });
});
