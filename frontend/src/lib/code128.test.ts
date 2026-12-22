import { describe, expect, it } from 'vitest';
import { PATRONES_CODE128, modulosCode128, simbolosCode128, svgCode128 } from './code128';

describe('Code 128', () => {
  it('cada patrón mide 11 módulos (el fin, 13) y no se repite', () => {
    expect(PATRONES_CODE128).toHaveLength(107);
    PATRONES_CODE128.forEach((p, i) => {
      const suma = p.split('').reduce((s, d) => s + Number(d), 0);
      expect(suma).toBe(i === 106 ? 13 : 11);
    });
    expect(new Set(PATRONES_CODE128).size).toBe(107);
  });

  it('juego B con su dígito verificador', () => {
    // 104 + 48·1 + 42·2 + 42·3 + 17·4 + 18·5 + 19·6 + 35·7 = 879; 879 mod 103 = 55.
    const s = simbolosCode128('PJJ123C');
    expect(s[0]).toBe(104);
    expect(s[s.length - 2]).toBe(55);
    expect(s[s.length - 1]).toBe(106);
  });

  it('juego C para números y cambia a B si sobra un dígito', () => {
    // 7501055363803 (EAN-13 de 13 dígitos): 6 pares en C y el último dígito en B.
    const s = simbolosCode128('7501055363803');
    expect(s.slice(0, 7)).toEqual([105, 75, 1, 5, 53, 63, 80]);
    expect(s[7]).toBe(100);
    expect(s[8]).toBe('3'.charCodeAt(0) - 32);
    const par = simbolosCode128('123456');
    expect(par.slice(0, 4)).toEqual([105, 12, 34, 56]);
  });

  it('arma los módulos y el SVG', () => {
    const m = modulosCode128('AB');
    // inicio + 2 + verificador = 4 símbolos de 11, más el fin de 13.
    expect(m.reduce((a, b) => a + b, 0)).toBe(4 * 11 + 13);
    expect(svgCode128('AB')).toMatch(/^<svg[^>]+viewBox="0 0 77 50"/);
  });

  it('rechaza lo que Code 128 no admite', () => {
    expect(() => simbolosCode128('')).toThrow();
    expect(() => simbolosCode128('Ñ')).toThrow();
  });
});
