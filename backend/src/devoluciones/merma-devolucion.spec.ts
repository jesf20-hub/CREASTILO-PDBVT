import { condicionDe, darDeBajaLoDevuelto } from './merma-devolucion';

describe('devolución no revendible (ADR-015)', () => {
  it('sin condición es REVENDIBLE y acepta minúsculas', () => {
    expect(condicionDe({})).toBe('REVENDIBLE');
    expect(condicionDe({ condicion: 'merma', motivoMermaId: 3 })).toBe('MERMA');
  });

  it('MERMA exige motivo y una condición desconocida se rechaza', () => {
    expect(() => condicionDe({ condicion: 'MERMA' })).toThrow(/motivo de la merma/);
    expect(() => condicionDe({ condicion: 'ROTO' })).toThrow(/Condición no válida/);
  });

  it('da de baja cada componente regresado desde su mismo lote y costo', async () => {
    const creadas: any[] = [];
    const tx: any = {
      almacen: { findUnique: jest.fn().mockResolvedValue({ id: 1, activo: true }) },
      motivo: { findFirst: jest.fn().mockResolvedValue({ id: 7, descripcion: 'Golpeado', evitable: true }) },
      merma: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) => { creadas.push(data); return { id: creadas.length, folio: `MR-${creadas.length}` }; }),
        update: jest.fn().mockImplementation(({ data }) => data),
      },
    };
    const salida = jest.fn().mockImplementation((_tx, a) => a.deLotes.map((d: any) => ({ ...d })));
    const out = await darDeBajaLoDevuelto(tx, { salida } as any, {
      regresos: [
        { productoId: 10, loteId: 5, cantidad: 2, costo: 21 },
        { productoId: 11, loteId: null, cantidad: 1, costo: 8.5 },
      ],
      almacenId: 1, motivoMermaId: 7, usuarioId: 1, devolucionDetalleId: 99, nota: 'Devolución DEV-1',
    });
    expect(creadas.map((c) => [c.productoId, c.cantidad, c.origenTipo, c.origenId])).toEqual([[10, 2, 'DEVOLUCION', 99], [11, 1, 'DEVOLUCION', 99]]);
    expect(salida.mock.calls[0][1].deLotes).toEqual([{ loteId: 5, cantidad: 2, costo: 21 }]);
    expect(out.map((m: any) => m.costoTotal)).toEqual([42, 8.5]);
  });
});
