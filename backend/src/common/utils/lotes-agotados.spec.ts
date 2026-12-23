import { revisarLotes } from '../../../prisma/lotes-agotados';

describe('script lotes-agotados (ADR-016)', () => {
  const antes = process.env.ERP_MODO;
  afterEach(() => { if (antes === undefined) delete process.env.ERP_MODO; else process.env.ERP_MODO = antes; });
  const db = (): any => ({
    productoLote: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
    inventario: { updateMany: jest.fn().mockResolvedValue({ count: 5 }) },
    $queryRaw: jest.fn().mockResolvedValue([]),
  });

  it('en el principal sólo pasa a AGOTADO los lotes vacíos', async () => {
    process.env.ERP_MODO = 'NUBE';
    const p = db();
    await expect(revisarLotes(p)).resolves.toEqual({ agotados: 2, porSubir: 0, descuadres: [] });
    expect(p.productoLote.updateMany).toHaveBeenCalledTimes(1);
    expect(p.productoLote.updateMany.mock.calls[0][0]).toEqual({
      where: { estatus: 'DISPONIBLE', cantidadActual: { lte: 0 } }, data: { estatus: 'AGOTADO' },
    });
    expect(p.inventario.updateMany).not.toHaveBeenCalled();
  });

  it('en una tienda marca lotes y existencias para que suban otra vez', async () => {
    process.env.ERP_MODO = 'TIENDA';
    const p = db();
    await expect(revisarLotes(p)).resolves.toMatchObject({ agotados: 2, porSubir: 7 });
    expect(p.inventario.updateMany.mock.calls[0][0].data.updatedAt).toBeInstanceOf(Date);
  });
});
