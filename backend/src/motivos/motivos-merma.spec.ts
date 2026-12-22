import { MOTIVOS_MERMA, sembrarMotivosMerma } from '../../prisma/motivos-merma';

/** Base en memoria con lo mínimo que usa sembrarMotivosMerma. */
function baseFalsa(filas: any[]) {
  let id = 100;
  const coincide = (f: any, w: any) =>
    f.tipo === w.tipo &&
    (w.codigo === undefined || f.codigo === w.codigo) &&
    (w.descripcion === undefined || w.descripcion.in.includes(f.descripcion));
  return {
    filas,
    motivo: {
      findFirst: jest.fn(async ({ where }) => filas.filter((f) => coincide(f, where)).sort((a, b) => a.id - b.id)[0] ?? null),
      update: jest.fn(async ({ where, data }) => Object.assign(filas.find((f) => f.id === where.id), data)),
      create: jest.fn(async ({ data }) => { const f = { id: id++, ...data }; filas.push(f); return f; }),
    },
  };
}

describe('catálogo de motivos de merma (ADR-015)', () => {
  it('trae los 8 del CRM, con robo evitable y lo propio del producto no evitable', () => {
    expect(MOTIVOS_MERMA.map((m) => m.codigo)).toEqual(['podrido', 'golpeado', 'deshidratado', 'seleccion', 'merma_peso', 'caducado', 'plaga', 'robo']);
    const noEvitables = MOTIVOS_MERMA.filter((m) => !m.evitable).map((m) => m.codigo);
    expect(noEvitables).toEqual(['deshidratado', 'seleccion', 'merma_peso']);
  });

  it('liga los motivos del seed anterior sin duplicarlos y corrige el robo', async () => {
    const db = baseFalsa([
      { id: 15, tipo: 'MERMA', descripcion: 'Producto dañado', codigo: null, evitable: true },
      { id: 16, tipo: 'MERMA', descripcion: 'Producto caducado', codigo: null, evitable: true },
      { id: 17, tipo: 'MERMA', descripcion: 'Robo o faltante', codigo: null, evitable: false },
      { id: 18, tipo: 'DEVOLUCION', descripcion: 'Producto caducado', codigo: null, evitable: true },
    ]);
    expect(await sembrarMotivosMerma(db as any)).toEqual({ creados: 5, ligados: 3 });
    expect(db.filas.find((f) => f.id === 17)).toMatchObject({ codigo: 'robo', evitable: true, descripcion: 'Robo o faltante' });
    expect(db.filas.find((f) => f.id === 18).codigo).toBeNull();
    expect(db.filas.filter((f) => f.tipo === 'MERMA')).toHaveLength(8);
  });

  it('una segunda corrida no cambia lo que el usuario editó', async () => {
    const db = baseFalsa([]);
    await sembrarMotivosMerma(db as any);
    Object.assign(db.filas.find((f) => f.codigo === 'robo'), { evitable: false, descripcion: 'Robo hormiga' });
    expect(await sembrarMotivosMerma(db as any)).toEqual({ creados: 0, ligados: 0 });
    expect(db.filas.find((f) => f.codigo === 'robo')).toMatchObject({ evitable: false, descripcion: 'Robo hormiga' });
  });
});
