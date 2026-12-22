import { leerFecha, parseCsv } from './bancos.service';

describe('estado de cuenta: lectura del CSV', () => {
  it('respeta comillas, comas dentro de comillas y comillas dobles', () => {
    const filas = parseCsv('fecha,concepto,monto\r\n01/12/2026,"Depósito, terminal ""A""",1500.00\n', ',');
    expect(filas).toEqual([
      ['fecha', 'concepto', 'monto'],
      ['01/12/2026', 'Depósito, terminal "A"', '1500.00'],
    ]);
  });

  it('lee punto y coma como separador', () => {
    expect(parseCsv('a;b\n1;2', ';')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('entiende las fechas de los bancos mexicanos y rechaza las imposibles', () => {
    expect(leerFecha('2026-12-05')).toBe('2026-12-05');
    expect(leerFecha('05/12/2026')).toBe('2026-12-05');
    expect(leerFecha('5-12-26')).toBe('2026-12-05');
    expect(leerFecha('2026/12/05')).toBe('2026-12-05');
    expect(leerFecha('31/02/2026')).toBeNull();
    expect(leerFecha('ayer')).toBeNull();
  });
});
