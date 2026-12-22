import { totalesAjustesMermas } from './ajustes-mermas.service';

describe('totales de ajustes y mermas (ADR-015)', () => {
  it('separa sobrantes, faltantes y mermas; el neto los suma con signo', () => {
    const t = totalesAjustesMermas([
      { tipo: 'AJUSTE_POSITIVO', costo: 42 },
      { tipo: 'AJUSTE_NEGATIVO', costo: -10.5 },
      { tipo: 'MERMA', costo: -63 },
      { tipo: 'MERMA', costo: -0.1 },
    ]);
    expect(t).toEqual({ sobrantes: 42, faltantes: -10.5, mermas: -63.1, neto: -31.6 });
  });

  it('sin filas da ceros', () => {
    expect(totalesAjustesMermas([])).toEqual({ sobrantes: 0, faltantes: 0, mermas: 0, neto: 0 });
  });
});
