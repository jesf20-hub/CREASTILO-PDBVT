import { MermasService } from './mermas.service';
import { rangoIds } from '../sync/modo';

// La tienda es dueña de su inventario: si el principal cancelara su merma, la tienda nunca se
// enteraría y cada servidor tendría una cifra distinta.
describe('cancelar una merma que subió de una tienda (ADR-016)', () => {
  const deTienda = rangoIds(3).desde + 1;
  const armar = (id: number, sync: any) => {
    const tx: any = {
      merma: { findUnique: jest.fn().mockResolvedValue({ id, folio: 'S3-MR-1', almacenId: 10, productoId: 1, estatus: 'ACTIVA' }), update: jest.fn(async ({ data }) => data) },
      almacen: { findUnique: jest.fn().mockResolvedValue({ sucursalId: 3 }) },
      sucursalSync: { findUnique: jest.fn().mockResolvedValue(sync) },
      movimientoInventario: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const lotes: any = { entrada: jest.fn() };
    const s = new MermasService({ $transaction: (fn: any) => fn(tx) } as any, { getAlmacenIdsForTenant: jest.fn().mockResolvedValue(null) } as any, lotes);
    return { s, tx, lotes };
  };

  it('el principal no la cancela mientras la tienda tenga su servidor', async () => {
    const { s, tx, lotes } = armar(deTienda, { activo: true });
    await expect(s.cancelar(deTienda, { motivo: 'x' }, 1)).rejects.toThrow('se cancela en la tienda');
    expect(lotes.entrada).not.toHaveBeenCalled();
    expect(tx.merma.update).not.toHaveBeenCalled();
  });

  it('sí la cancela si la tienda ya no se sincroniza', async () => {
    const { s } = armar(deTienda, { activo: false });
    await expect(s.cancelar(deTienda, { motivo: 'x' }, 1)).resolves.toMatchObject({ estatus: 'CANCELADA' });
  });

  it('una merma propia del principal se cancela como siempre', async () => {
    const { s } = armar(7, { activo: true });
    await expect(s.cancelar(7, { motivo: 'x' }, 1)).resolves.toMatchObject({ estatus: 'CANCELADA' });
  });
});
