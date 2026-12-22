import { BadRequestException } from '@nestjs/common';
import { TransformacionesService } from './transformaciones.service';

/** Reparto del costo de las entradas entre las salidas (Fase 4, ADR-014). */
describe('TransformacionesService.repartir', () => {
  it('sin participaciones reparte por cantidad', () => {
    expect(TransformacionesService.repartir(300, [{ cantidad: 20 }, { cantidad: 10 }])).toEqual([
      { participacion: 0.666667, costo: 200 },
      { participacion: 0.333333, costo: 100 },
    ]);
  });

  it('con participaciones mandan ellas (la primera vale más que la segunda)', () => {
    const r = TransformacionesService.repartir(100, [{ cantidad: 10, participacion: 3 }, { cantidad: 10, participacion: 1 }]);
    expect(r.map((x) => x.costo)).toEqual([75, 25]);
  });

  it('la última salida se lleva el redondeo: el total cuadra al centavo', () => {
    const r = TransformacionesService.repartir(100, [{ cantidad: 1 }, { cantidad: 1 }, { cantidad: 1 }]);
    expect(r.map((x) => x.costo)).toEqual([33.33, 33.33, 33.34]);
    expect(r.reduce((s, x) => s + x.costo, 0)).toBeCloseTo(100, 10);
  });

  it('la merma no se descuenta: el mismo costo queda en menos kilos', () => {
    // Bulto de 25 kg a $500; salen 24 kg: cada kilo cuesta 20.83, no 20.
    const [kg] = TransformacionesService.repartir(500, [{ cantidad: 24 }]);
    expect(kg.costo).toBe(500);
    expect(Math.round((kg.costo / 24) * 100) / 100).toBe(20.83);
  });

  it('participaciones en cero se ignoran y reparte por cantidad', () => {
    expect(TransformacionesService.repartir(10, [{ cantidad: 1, participacion: 0 }, { cantidad: 1 }]).map((x) => x.costo)).toEqual([5, 5]);
  });

  it('sin nada que repartir falla', () => {
    expect(() => TransformacionesService.repartir(10, [{ cantidad: 0 }])).toThrow(BadRequestException);
  });
});
