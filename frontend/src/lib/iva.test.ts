import { describe, expect, it } from 'vitest';
import { ivaDeRenglones, tasaIva } from './iva';

describe('tasaIva', () => {
  it('respeta la tasa 0 de los abarrotes exentos', () => {
    expect(tasaIva({ iva: 0 })).toBe(0);
    expect(tasaIva({ iva: '0.00' })).toBe(0);
  });

  it('usa la tasa del producto', () => {
    expect(tasaIva({ iva: '16.00' })).toBe(16);
    expect(tasaIva({ iva: 8 })).toBe(8);
  });

  it('16 si el producto no trae tasa', () => {
    expect(tasaIva({})).toBe(16);
    expect(tasaIva(undefined)).toBe(16);
  });
});

describe('ivaDeRenglones', () => {
  it('suma el IVA de cada renglón con su tasa, después del descuento', () => {
    const items = [
      { cantidad: 2, precioUnitario: 50, descuento: 0, iva: 0 },
      { cantidad: 1, precioUnitario: 100, descuento: 10, iva: 16 },
    ];
    expect(ivaDeRenglones(items)).toBeCloseTo(14.4);
  });

  it('un renglón sin tasa (venta pausada vieja) cuenta al 16', () => {
    expect(ivaDeRenglones([{ cantidad: 1, precioUnitario: 100 }])).toBeCloseTo(16);
  });
});
