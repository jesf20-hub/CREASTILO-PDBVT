import { dictaminar, faltante, masEstricto, importe } from './calculos';

const base = { actual: 5, comprometida: 0, enCamino: 0, puntoReorden: 10, maxima: 40 };

describe('faltante', () => {
  it('propone llegar a la existencia máxima y el mínimo para rebasar el punto de reorden', () => {
    expect(faltante(base)).toEqual({ minimo: 6, sugerido: 35 });
    expect(faltante({ ...base, actual: 0 })).toEqual({ minimo: 11, sugerido: 40 });
  });

  it('sin máxima útil propone dos veces el punto de reorden', () => {
    expect(faltante({ ...base, maxima: 0 })).toEqual({ minimo: 6, sugerido: 15 });
  });

  it('respeta una máxima igual al punto de reorden, sin dejar de rebasarlo', () => {
    expect(faltante({ ...base, maxima: 10 })).toEqual({ minimo: 6, sugerido: 6 });
    expect(faltante({ ...base, actual: 10, maxima: 10 })).toEqual({ minimo: 1, sugerido: 1 });
    // Por debajo del punto de reorden no sirve de tope: el doble
    expect(faltante({ ...base, maxima: 9 })).toEqual({ minimo: 6, sugerido: 15 });
  });

  it('no pide si lo que viene en camino alcanza o no hay punto de reorden', () => {
    expect(faltante({ ...base, enCamino: 20 })).toBeNull();
    expect(faltante({ ...base, puntoReorden: 0 })).toBeNull();
  });

  it('descuenta lo comprometido', () => {
    expect(faltante({ ...base, actual: 12, comprometida: 4 })).toEqual({ minimo: 3, sugerido: 32 });
  });

  it('pide cuando la proyectada queda justo en el punto de reorden', () => {
    expect(faltante({ ...base, actual: 10 })).toEqual({ minimo: 1, sugerido: 30 });
  });

  it('con existencia decimal pide cantidades enteras que rebasan el punto de reorden', () => {
    expect(faltante({ ...base, actual: 5.5 })).toEqual({ minimo: 5, sugerido: 35 });
  });

  it('no se deja engañar por el ruido de punto flotante', () => {
    // 0.1 + 0.2 = 0.30000000000000004: es igual al punto de reorden, no mayor
    expect(faltante({ actual: 0.1, comprometida: 0, enCamino: 0.2, puntoReorden: 0.3, maxima: 0 }))
      .toEqual({ minimo: 1, sugerido: 1 });
    // 1.1 - 0.1 = 1.0000000000000002 de faltante no debe subir la sugerencia
    expect(faltante({ actual: 0.1, comprometida: 0, enCamino: 0, puntoReorden: 0.5, maxima: 1.1 }))
      .toEqual({ minimo: 1, sugerido: 1 });
  });

  it('el sugerido nunca es menor que el mínimo', () => {
    // máxima 10.5 apenas arriba del reorden 10: faltan 0.5 para la máxima, pero 1 para rebasar
    expect(faltante({ ...base, actual: 10, maxima: 10.5 })).toEqual({ minimo: 1, sugerido: 1 });
  });
});

describe('dictaminar', () => {
  it.each([
    [100000, 60000, 30000, true, 'FAVORABLE'],
    [100000, 70000, 30000, true, 'FAVORABLE'],
    [100000, 80000, 30000, true, 'CON_RESERVA'],
    [100000, 100000, 30000, true, 'CON_RESERVA'],
    [100000, 100001, 0, true, 'DESFAVORABLE'],
    [0, 50000, 0, false, 'CON_RESERVA'],
  ])('disponible %i, total %i, reserva %i, bancos %s → %s', (disponible, total, reserva, hayBancos, esperado) => {
    expect(dictaminar({ disponible, total, reserva, hayBancos })).toBe(esperado);
  });
});

describe('masEstricto', () => {
  it('se queda con el dictamen más duro, en cualquier orden', () => {
    expect(masEstricto('DESFAVORABLE', 'FAVORABLE')).toBe('DESFAVORABLE');
    expect(masEstricto('FAVORABLE', 'CON_RESERVA')).toBe('CON_RESERVA');
    expect(masEstricto('FAVORABLE', 'FAVORABLE')).toBe('FAVORABLE');
  });
});

describe('importe', () => {
  it.each([
    [2, 50, 0, 10000, 0],
    [1, 100, 16, 10000, 1600],
    [1, 1.005, 16, 101, 16], // en punto flotante, 1.005 × 100 = 100.49999
    [0, 10, 16, 0, 0],
  ])('%p × %p con IVA %p da %p y %p centavos', (cantidad, costo, tasa, subtotal, iva) => {
    expect(importe(cantidad, costo, tasa)).toEqual({ subtotal, iva });
  });
});
