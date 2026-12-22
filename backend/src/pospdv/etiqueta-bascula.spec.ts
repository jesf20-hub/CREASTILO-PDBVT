import { armarEtiqueta, candidatosPlu, digitoVerificador, kilosDeEtiqueta, leerEtiqueta } from './etiqueta-bascula';

/** Etiquetas de báscula EAN-13 20–29 (Fase 4, ADR-014). */
describe('etiqueta de báscula', () => {
  it('arma y lee una etiqueta de peso (PLU de 5)', () => {
    const e = armarEtiqueta('00421', 1250);
    expect(e).toMatch(/^200042101250\d$/);
    expect(leerEtiqueta(e, 'PESO')).toEqual({ plu: '00421', valor: 1250, modo: 'PESO' });
  });

  it('el dígito verificador manda: uno malo no es etiqueta', () => {
    const e = armarEtiqueta('00421', 1250);
    const malo = e.slice(0, 12) + ((Number(e[12]) + 1) % 10);
    expect(leerEtiqueta(malo, 'PESO')).toBeNull();
    // EAN-13 conocido: 7501000111206 (no empieza con 2: no es de báscula).
    expect(digitoVerificador('750100011120')).toBe(6);
    expect(leerEtiqueta('7501000111206', 'PESO')).toBeNull();
  });

  it('apagado no lee nada; PLU de 4 y de 6 reparten distinto', () => {
    const e4 = armarEtiqueta('0421', 123456, '21', 4);
    expect(leerEtiqueta(e4, 'NO')).toBeNull();
    expect(leerEtiqueta(e4, 'PESO', 4)).toEqual({ plu: '0421', valor: 123456, modo: 'PESO' });
    const e6 = armarEtiqueta('000421', 1999, '22', 6);
    expect(leerEtiqueta(e6, 'PRECIO', 6)).toEqual({ plu: '000421', valor: 1999, modo: 'PRECIO' });
  });

  it('kilos: por peso en gramos, o precio entre el precio por kilo', () => {
    expect(kilosDeEtiqueta({ plu: '1', valor: 1250, modo: 'PESO' }, 0)).toBe(1.25);
    // $45.00 de producto a $30/kg = 1.5 kg.
    expect(kilosDeEtiqueta({ plu: '1', valor: 4500, modo: 'PRECIO' }, 30)).toBe(1.5);
    expect(kilosDeEtiqueta({ plu: '1', valor: 4500, modo: 'PRECIO' }, 0)).toBe(0);
  });

  it('PLU con ceros a la izquierda prueba los dos códigos', () => {
    expect(candidatosPlu('00421')).toEqual(['00421', '421']);
    expect(candidatosPlu('00000')).toEqual(['00000', '0']);
  });
});
