import { Prisma } from '@prisma/client';
import { AutoPoService } from './auto-po.service';

const liga = (proveedorId: number, ultimoCosto: number | Prisma.Decimal, extra: any = {}) => ({
  proveedorId, ultimoCosto, esPrincipal: false, activo: true,
  proveedor: { razonSocial: `Proveedor ${proveedorId}`, estatus: 'ACTIVO' }, ...extra,
});

async function generar(proveedores: any[], consulta?: (where: any) => void) {
  const prisma = {
    inventario: {
      fields: {},
      findMany: jest.fn().mockResolvedValue([
        { productoId: 1, existenciaActual: 2, puntoReorden: 10, producto: { descripcionCorta: 'Arroz', precioCompra: 7, proveedores } },
      ]),
    },
    ordenCompra: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn(async ({ data }: any) => data) },
  };
  await new AutoPoService(prisma as any).generarOrdenesAutomaticas(1, 2, 3);
  consulta?.(prisma.inventario.findMany.mock.calls[0][0].where);
  return prisma.ordenCompra.create.mock.calls.map(([{ data }]: any) => [data.proveedorId, data.detalles.create[0].costoUnitario]);
}

describe('AutoPoService: a qué proveedor se le pide', () => {
  it('con dos preferidos gana el más barato de ellos, aunque haya un no preferido más barato', async () => {
    expect(await generar([liga(10, 32.5, { esPrincipal: true }), liga(11, 31.8, { esPrincipal: true }), liga(12, 30.9)]))
      .toEqual([[11, 31.8]]);
  });

  it.each([
    ['la liga', { activo: false }],
    ['el proveedor', { proveedor: { razonSocial: 'Cerrado', estatus: 'INACTIVO' } }],
  ])('no elige a un preferido si está inactiva %s', async (_, inactivo) => {
    expect(await generar([liga(10, 1, { esPrincipal: true, ...inactivo }), liga(11, 9, { esPrincipal: true })])).toEqual([[11, 9]]);
  });

  it('sin preferidos le pide al más barato de todos', async () => {
    expect(await generar([liga(10, 6), liga(11, 5)])).toEqual([[11, 5]]);
  });

  it('si nadie tiene costo propio usa el precio de compra', async () => {
    expect(await generar([liga(10, new Prisma.Decimal(0), { esPrincipal: true })])).toEqual([[10, 7]]);
  });

  it('no pide paquetes: no tienen existencia propia', async () => {
    let where: any;
    await generar([liga(10, 5)], (w) => { where = w; });
    expect(where).toMatchObject({ almacenId: 2, producto: { esCompuesto: false } });
  });

  it('sin proveedor activo no hace orden', async () => {
    expect(await generar([liga(10, 5, { activo: false })])).toEqual([]);
  });
});
