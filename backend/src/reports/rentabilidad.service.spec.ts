import { calcularRentabilidad } from './rentabilidad.service';

const productos = new Map([
  [1, { codigo: 'MAN', nombre: 'Manzana' }],
  [2, { codigo: 'ARR', nombre: 'Arroz' }],
]);

describe('calcularRentabilidad (utilidad real después de merma)', () => {
  it('resta la merma de la utilidad bruta: compra a $18, venta a $24, se pudre 8%', () => {
    // 100 kg vendidos a $24 con costo $18 → utilidad bruta $600; 8 kg podridos a $18 = $144.
    const r = calcularRentabilidad(
      [{ productoId: 1, subtotal: 2400, utilidad: 600, cantidad: 100 }],
      [],
      [{ productoId: 1, costoTotal: 144, cantidad: 8 }],
      productos,
    );
    expect(r.resumen).toMatchObject({ ingresos: 2400, costoVenta: 1800, utilidadBruta: 600, merma: 144, utilidadReal: 456 });
    expect(r.resumen.margenBruto).toBe(25);
    expect(r.resumen.margenReal).toBe(19);
    expect(r.resumen.mermaSobreUtilidad).toBe(24);
    expect(r.porProducto[0]).toMatchObject({ codigo: 'MAN', producto: 'Manzana', cantidadMerma: 8, utilidadReal: 456 });
  });

  it('una devolución quita lo vendido y regresa su costo', () => {
    const r = calcularRentabilidad(
      [{ productoId: 2, subtotal: 1000, utilidad: 200, cantidad: 10 }],
      [{ productoId: 2, subtotal: 100, cantidad: 1, costoUnitario: 80 }],
      [],
      productos,
    );
    expect(r.resumen).toMatchObject({ vendido: 1000, devuelto: 100, ingresos: 900, costoVenta: 720, utilidadBruta: 180, utilidadReal: 180 });
    expect(r.porProducto[0].cantidadVendida).toBe(9);
  });

  it('un producto sólo con merma aparece con pérdida y va primero', () => {
    const r = calcularRentabilidad(
      [{ productoId: 2, subtotal: 500, utilidad: 100, cantidad: 5 }],
      [],
      [{ productoId: 1, costoTotal: 50, cantidad: 3 }],
      productos,
    );
    expect(r.porProducto.map((f) => f.productoId)).toEqual([1, 2]);
    expect(r.porProducto[0]).toMatchObject({ vendido: 0, merma: 50, utilidadReal: -50, margenReal: 0 });
    expect(r.resumen.utilidadReal).toBe(50);
  });

  it('sin movimientos da ceros, sin dividir entre cero', () => {
    const r = calcularRentabilidad([], [], [], productos);
    expect(r.resumen).toMatchObject({ ingresos: 0, utilidadReal: 0, margenReal: 0, mermaSobreUtilidad: 0 });
    expect(r.porProducto).toEqual([]);
  });
});
