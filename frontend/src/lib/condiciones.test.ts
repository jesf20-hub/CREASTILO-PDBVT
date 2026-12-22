import { describe, expect, it } from 'vitest';
import { aplicar, completa, cumple, describir, diaTienda, plegar, type Campo } from './condiciones';

const campos: Record<string, Campo> = {
  cliente: { label: 'Cliente', tipo: 'texto' },
  total: { label: 'Total', tipo: 'numero', dinero: true },
  fecha: { label: 'Fecha', tipo: 'fecha' },
  tipo: { label: 'Tipo', tipo: 'lista' },
};
const filas = [
  { cliente: 'Abarrotes Ñandú', total: 1500, fecha: '2026-12-21T18:30:00.000Z', tipo: 'CREDITO' },
  { cliente: 'Tienda La Esperanza', total: 300, fecha: '2026-12-22T01:30:00.000Z', tipo: 'CONTADO' },
  { cliente: 'Mostrador', total: 80, fecha: '2026-12-22T20:00:00.000Z', tipo: 'CONTADO' },
];

describe('condiciones (ADR-014)', () => {
  it('el texto ignora mayúsculas y acentos', () => {
    expect(plegar('  Ñandú  ')).toBe('nandu');
    expect(aplicar(filas, { coincidir: 'todas', condiciones: [{ f: 'cliente', op: 'contiene', v: 'nandu' }] }, campos)).toHaveLength(1);
  });

  it('números: mayor, entre (en cualquier orden) y distinto', () => {
    expect(aplicar(filas, { coincidir: 'todas', condiciones: [{ f: 'total', op: 'mayor', v: 200 }] }, campos)).toHaveLength(2);
    expect(aplicar(filas, { coincidir: 'todas', condiciones: [{ f: 'total', op: 'entre', v: 500, v2: 50 }] }, campos).map((r) => r.total)).toEqual([300, 80]);
    expect(cumple(null, { f: 'total', op: 'distinto', v: 5 }, campos.total)).toBe(true);
  });

  it('fechas en el día de la tienda, no en UTC', () => {
    // 01:30 UTC del 22 es todavía el 21 en Chihuahua.
    expect(diaTienda('2026-12-22T01:30:00.000Z')).toBe('2026-12-21');
    expect(aplicar(filas, { coincidir: 'todas', condiciones: [{ f: 'fecha', op: 'igual', v: '2026-12-21' }] }, campos)).toHaveLength(2);
  });

  it('listas: es uno de / no es uno de', () => {
    expect(aplicar(filas, { coincidir: 'todas', condiciones: [{ f: 'tipo', op: 'en', v: ['CREDITO'] }] }, campos)).toHaveLength(1);
    expect(aplicar(filas, { coincidir: 'todas', condiciones: [{ f: 'tipo', op: 'no_en', v: 'credito, otro' }] }, campos)).toHaveLength(2);
  });

  it('"todas" exige todas; "alguna" con una basta', () => {
    const condiciones = [{ f: 'total', op: 'mayor' as const, v: 1000 }, { f: 'cliente', op: 'igual' as const, v: 'mostrador' }];
    expect(aplicar(filas, { coincidir: 'todas', condiciones }, campos)).toHaveLength(0);
    expect(aplicar(filas, { coincidir: 'alguna', condiciones }, campos)).toHaveLength(2);
  });

  it('una condición incompleta o de otro reporte no filtra', () => {
    expect(completa({ f: 'total', op: 'entre', v: 1 }, campos.total)).toBe(false);
    expect(completa({ f: 'total', op: 'contiene', v: 1 }, campos.total)).toBe(false);
    expect(aplicar(filas, { coincidir: 'todas', condiciones: [{ f: 'no-existe', op: 'igual', v: 'x' }, { f: 'cliente', op: 'contiene', v: '' }] }, campos)).toHaveLength(3);
  });

  it('describe la condición para el chip', () => {
    expect(describir({ f: 'total', op: 'entre', v: 100, v2: 1000 }, campos.total)).toBe('Total entre $100.00 y $1,000.00');
    expect(describir({ f: 'fecha', op: 'mayor', v: '2026-12-01' }, campos.fecha)).toBe('Fecha después del 01/12/2026');
  });
});
