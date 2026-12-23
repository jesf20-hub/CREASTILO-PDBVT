import { ordenarProveedores } from './proveedor-preferido';

const op = (proveedorId: number, costoPropio: number, esPrincipal = false) => ({ proveedorId, costoPropio, esPrincipal });
const orden = (...opciones: ReturnType<typeof op>[]) => ordenarProveedores(opciones).map((o) => o.proveedorId);

describe('ordenarProveedores', () => {
  it('entre varios preferidos gana el más barato, aunque un no preferido cueste menos', () => {
    expect(orden(op(1, 32.5, true), op(2, 31.8, true), op(3, 30.9))).toEqual([2, 1, 3]);
  });

  it('sin preferidos gana el más barato de todos', () => {
    expect(orden(op(1, 32.5), op(2, 31.8), op(3, 30.9))).toEqual([3, 2, 1]);
  });

  it('el que no tiene costo propio va después del que sí', () => {
    expect(orden(op(1, 0, true), op(2, 40, true))).toEqual([2, 1]);
    expect(orden(op(1, 0), op(2, 40))).toEqual([2, 1]);
  });

  it('en empate gana el id menor', () => {
    expect(orden(op(9, 10, true), op(4, 10, true))).toEqual([4, 9]);
  });

  it('no cambia el arreglo original', () => {
    const opciones = [op(2, 8), op(1, 5)];
    ordenarProveedores(opciones);
    expect(opciones.map((o) => o.proveedorId)).toEqual([2, 1]);
  });
});
