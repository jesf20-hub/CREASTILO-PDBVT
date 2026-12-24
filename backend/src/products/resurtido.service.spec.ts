import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { ResurtidoService } from './resurtido.service';
import { FiltroResurtidoDto, GuardarMinimosDto, GuardarProveedorDto } from './dto/resurtido.dto';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { BarcodeService } from './barcode.service';
import { PriceService } from './price.service';
import { PaqueteService } from './paquete.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { PERMISSIONS_KEY } from '../common/decorators/permissions.decorator';
import { conEnv } from '../../test/entorno';
import { AUDIT_KEY } from '../common/decorators/audit.decorator';

// Las mismas opciones que main.ts
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  transformOptions: { enableImplicitConversion: true },
});
const validar = (metatype: any, valor: unknown, type: 'body' | 'query' = 'body') => pipe.transform(valor, { type, metatype });

const D = (n: number) => new Prisma.Decimal(n);
const liga = (proveedorId: number, costo: number, esPrincipal = false) => ({
  proveedorId, esPrincipal, ultimoCosto: D(costo), proveedor: { razonSocial: `Proveedor ${proveedorId}` },
});
const almacen = (id: number, sucursalId: number, extra: object = {}) => ({
  id, nombre: `Almacén ${id}`, sucursalId, activo: true, tipo: 'PRINCIPAL', sucursal: { nombre: `Sucursal ${sucursalId}` }, ...extra,
});

/** `alcance`: almacenes del tenant (null = sin restricción). `conServidor`: sucursales con servidor propio. */
function armar({ alcance = null as number[] | null, conServidor = [] as number[] } = {}) {
  const almacenes = [almacen(1, 10), almacen(2, 20)];
  const prisma: any = {
    producto: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0), findUnique: jest.fn().mockResolvedValue({ id: 5, esCompuesto: false }) },
    proveedor: { findUnique: jest.fn().mockResolvedValue({ id: 7, estatus: 'ACTIVO' }) },
    productoProveedor: {
      findMany: jest.fn().mockResolvedValue([]),
      upsert: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    inventario: { findMany: jest.fn().mockResolvedValue([]), upsert: jest.fn().mockResolvedValue({}) },
    almacen: {
      findUnique: jest.fn(async ({ where }: any) => almacenes.find((a) => a.id === where.id) ?? null),
      findMany: jest.fn(async ({ where }: any) => almacenes.filter((a) => (!where.id || where.id.in.includes(a.id)) && (!where.sucursalId || where.sucursalId === a.sucursalId))),
    },
    sucursalSync: { findMany: jest.fn().mockResolvedValue(conServidor.map((sucursalId) => ({ sucursalId }))) },
  };
  prisma.$transaction = jest.fn((fn: any) => fn(prisma));
  const tenantScope = { getAlmacenIdsForTenant: jest.fn().mockResolvedValue(alcance) };
  return { prisma, tenantScope, servicio: new ResurtidoService(prisma, tenantScope as any) };
}

const sinEscrituras = (prisma: any) => {
  expect(prisma.productoProveedor.upsert).not.toHaveBeenCalled();
  expect(prisma.productoProveedor.updateMany).not.toHaveBeenCalled();
  expect(prisma.inventario.upsert).not.toHaveBeenCalled();
};

describe('Resurtido: validación de lo que se captura', () => {
  const malos: [string, unknown][] = [
    ['negativo', -1], ['texto', 'abc'], ['número como texto', '5'], ['vacío', ''], ['nulo', null], ['booleano', true],
    ['cinco decimales', 1.23456], ['demasiado grande', 10_000_000], ['infinito', Infinity],
  ];

  it.each(malos)('rechaza un mínimo o máximo %s', async (_, malo) => {
    await expect(validar(GuardarMinimosDto, { puntoReorden: malo, existenciaMaxima: 0 })).rejects.toMatchObject({ status: 400 });
    await expect(validar(GuardarMinimosDto, { puntoReorden: 0, existenciaMaxima: malo })).rejects.toMatchObject({ status: 400 });
  });

  it.each(malos)('rechaza un costo %s', async (_, malo) => {
    await expect(validar(GuardarProveedorDto, { costo: malo })).rejects.toMatchObject({ status: 400 });
  });

  it.each([['texto', 'false'], ['número', 0], ['nulo', null]])('rechaza «preferido» como %s', async (_, malo) => {
    await expect(validar(GuardarProveedorDto, { preferido: malo })).rejects.toMatchObject({ status: 400 });
  });

  it.each([1e-7, -1e-7, 1.00001])('da 400 con mensaje claro, no 500, con %p', async (malo) => {
    const error = await validar(GuardarMinimosDto, { puntoReorden: malo, existenciaMaxima: 0 }).catch((e) => e);
    expect(error.status).toBe(400);
    expect(JSON.stringify(error.getResponse())).toContain('hasta 4 decimales');
    await expect(validar(GuardarProveedorDto, { costo: malo })).rejects.toMatchObject({ status: 400 });
  });

  it('exige los dos campos de los mínimos', async () => {
    await expect(validar(GuardarMinimosDto, { puntoReorden: 3 })).rejects.toMatchObject({ status: 400 });
    await expect(validar(GuardarMinimosDto, {})).rejects.toMatchObject({ status: 400 });
  });

  it('el mensaje dice en español qué está mal', async () => {
    const error = await validar(GuardarMinimosDto, { puntoReorden: '', existenciaMaxima: 0 }).catch((e) => e);
    expect(error.getResponse().message).toContain('«Pedir cuando baje a» debe ser un número con hasta 4 decimales');
  });

  it('acepta los límites y sólo conserva lo enviado', async () => {
    await expect(validar(GuardarMinimosDto, { puntoReorden: 0.0001, existenciaMaxima: 9_999_999 }))
      .resolves.toEqual({ puntoReorden: 0.0001, existenciaMaxima: 9_999_999 });
    expect(JSON.stringify(await validar(GuardarProveedorDto, { preferido: false }))).toBe('{"preferido":false}');
    expect(JSON.stringify(await validar(GuardarProveedorDto, { costo: 0 }))).toBe('{"costo":0}');
  });

  it('la consulta convierte los números y rechaza un filtro desconocido', async () => {
    await expect(validar(FiltroResurtidoDto, { almacenId: '1', page: '2', limit: '50' }, 'query'))
      .resolves.toEqual({ almacenId: 1, page: 2, limit: 50 });
    await expect(validar(FiltroResurtidoDto, { almacenId: '1', filtro: 'otro' }, 'query')).rejects.toMatchObject({ status: 400 });
    await expect(validar(FiltroResurtidoDto, {}, 'query')).rejects.toMatchObject({ status: 400 });
    await expect(validar(FiltroResurtidoDto, { almacenId: '1', limit: '1000' }, 'query')).rejects.toMatchObject({ status: 400 });
  });

  it('«Llenar hasta» menor que «Pedir cuando baje a» no se guarda', async () => {
    const { servicio, prisma } = armar();
    await expect(servicio.guardarMinimos(5, 1, { puntoReorden: 10, existenciaMaxima: 9 }, null))
      .rejects.toMatchObject({ status: 400, message: '«Llenar hasta» no puede ser menor que «Pedir cuando baje a»' });
    sinEscrituras(prisma);
  });

  it.each([['igual', 10], ['cero, que es sin tope', 0]])('«Llenar hasta» %s sí se guarda', async (_, existenciaMaxima) => {
    const { servicio, prisma } = armar();
    await servicio.guardarMinimos(5, 1, { puntoReorden: 10, existenciaMaxima }, null);
    expect(prisma.inventario.upsert).toHaveBeenCalled();
  });

  it('producto, proveedor o almacén que no existen dan 404', async () => {
    const { servicio, prisma } = armar();
    await expect(servicio.guardarMinimos(5, 99, { puntoReorden: 1, existenciaMaxima: 0 }, null)).rejects.toMatchObject({ status: 404 });
    await expect(servicio.listar({ almacenId: 99 }, null)).rejects.toMatchObject({ status: 404 });
    prisma.proveedor.findUnique.mockResolvedValue(null);
    await expect(servicio.guardarProveedor(5, 7, { costo: 1 })).rejects.toMatchObject({ status: 404 });
    prisma.producto.findUnique.mockResolvedValue(null);
    await expect(servicio.guardarProveedor(5, 7, { costo: 1 })).rejects.toMatchObject({ status: 404 });
    await expect(servicio.guardarMinimos(5, 1, { puntoReorden: 1, existenciaMaxima: 0 }, null)).rejects.toMatchObject({ status: 404 });
    await expect(servicio.detalle(5, null)).rejects.toMatchObject({ status: 404 });
    sinEscrituras(prisma);
  });

  it('quitar un proveedor que no está ligado da 404', async () => {
    const { servicio, prisma } = armar();
    prisma.productoProveedor.updateMany.mockResolvedValue({ count: 0 });
    await expect(servicio.quitarProveedor(5, 7)).rejects.toMatchObject({ status: 404 });
  });

  it('un proveedor INACTIVO no se puede ligar', async () => {
    const { servicio, prisma } = armar();
    prisma.proveedor.findUnique.mockResolvedValue({ id: 7, estatus: 'INACTIVO' });
    await expect(servicio.guardarProveedor(5, 7, { costo: 1 })).rejects.toMatchObject({ status: 400 });
    sinEscrituras(prisma);
  });

  it.each([['un vehículo', { tipo: 'VEHICULO' }], ['inactivo', { activo: false }]])('un almacén %s no lleva mínimos', async (_, extra) => {
    const { servicio, prisma } = armar();
    prisma.almacen.findUnique.mockResolvedValue(almacen(1, 10, extra));
    await expect(servicio.guardarMinimos(5, 1, { puntoReorden: 1, existenciaMaxima: 0 }, null)).rejects.toMatchObject({ status: 400 });
    sinEscrituras(prisma);
  });
});

describe('Resurtido: alcance del usuario y sucursales con servidor propio', () => {
  it('un almacén de otro tenant no se escribe ni se consulta', async () => {
    const { servicio, prisma, tenantScope } = armar({ alcance: [1] });
    await expect(servicio.guardarMinimos(5, 2, { puntoReorden: 1, existenciaMaxima: 0 }, 3)).rejects.toMatchObject({ status: 403 });
    await expect(servicio.listar({ almacenId: 2 }, 3)).rejects.toMatchObject({ status: 403 });
    expect(tenantScope.getAlmacenIdsForTenant).toHaveBeenCalledWith(3);
    expect(prisma.producto.findMany).not.toHaveBeenCalled();
    sinEscrituras(prisma);
  });

  it('las listas de almacenes sólo traen los del alcance, activos y que no son vehículo', async () => {
    const { servicio, prisma } = armar({ alcance: [1] });
    expect(await servicio.almacenes(3)).toEqual([{ id: 1, nombre: 'Almacén 1', sucursal: 'Sucursal 10', soloLectura: false }]);
    expect((await servicio.detalle(5, 3)).almacenes.map((a) => a.almacenId)).toEqual([1]);
    expect(prisma.almacen.findMany.mock.calls[0][0].where).toEqual({ activo: true, tipo: { not: 'VEHICULO' }, id: { in: [1] } });
  });

  it('sin tenant no se restringe', async () => {
    const { servicio } = armar();
    expect((await servicio.almacenes(null)).map((a) => a.id)).toEqual([1, 2]);
  });

  it('una sucursal con servidor propio se ve en sólo lectura y no se guarda', async () => {
    const { servicio, prisma } = armar({ conServidor: [20] });
    expect((await servicio.almacenes(null)).map((a) => a.soloLectura)).toEqual([false, true]);
    expect((await servicio.detalle(5, null)).almacenes.map((a) => a.soloLectura)).toEqual([false, true]);
    expect((await servicio.listar({ almacenId: 2 }, null)).soloLectura).toBe(true);
    expect((await servicio.listar({ almacenId: 1 }, null)).soloLectura).toBe(false);
    await expect(servicio.guardarMinimos(5, 2, { puntoReorden: 1, existenciaMaxima: 0 }, null))
      .rejects.toMatchObject({ status: 400, message: expect.stringContaining('se capturan en la tienda') });
    expect(prisma.sucursalSync.findMany.mock.calls[0][0].where).toEqual({ activo: true });
    sinEscrituras(prisma);
  });
});

describe('Resurtido en el servidor de una tienda (ERP_MODO=TIENDA)', () => {
  const enTienda = (fn: () => unknown) => conEnv({ ERP_MODO: 'TIENDA', ERP_SUCURSAL_ID: '20' }, fn);

  it('ahí sí se capturan los mínimos de su sucursal, aunque la base diga que tiene servidor propio', () => enTienda(async () => {
    const { servicio, prisma } = armar({ conServidor: [20] });
    expect(await servicio.almacenes(null)).toEqual([{ id: 2, nombre: 'Almacén 2', sucursal: 'Sucursal 20', soloLectura: false }]);
    expect((await servicio.listar({ almacenId: 2 }, null)).soloLectura).toBe(false);
    await servicio.guardarMinimos(5, 2, { puntoReorden: 3, existenciaMaxima: 0 }, null);
    expect(prisma.inventario.upsert).toHaveBeenCalledTimes(1);
  }));

  it('los de otra sucursal no se ven ni se guardan: no subirían al principal', () => enTienda(async () => {
    const { servicio, prisma } = armar();
    expect((await servicio.detalle(5, null)).almacenes.map((a) => a.almacenId)).toEqual([2]);
    await expect(servicio.listar({ almacenId: 1 }, null)).rejects.toMatchObject({ status: 400 });
    await expect(servicio.guardarMinimos(5, 1, { puntoReorden: 3, existenciaMaxima: 0 }, null))
      .rejects.toMatchObject({ status: 400, message: expect.stringContaining('su propia sucursal') });
    sinEscrituras(prisma);
  }));
});

describe('Resurtido: los paquetes quedan fuera', () => {
  it('no se les guardan mínimos ni proveedor, con un mensaje claro', async () => {
    const { servicio, prisma } = armar();
    prisma.producto.findUnique.mockResolvedValue({ id: 5, esCompuesto: true });
    const rechazo = { status: 400, message: expect.stringContaining('paquete') };
    await expect(servicio.guardarMinimos(5, 1, { puntoReorden: 1, existenciaMaxima: 0 }, null)).rejects.toMatchObject(rechazo);
    await expect(servicio.guardarProveedor(5, 7, { costo: 1 })).rejects.toMatchObject(rechazo);
    sinEscrituras(prisma);
  });
});

describe('Resurtido: datos', () => {
  const producto = (extra: object = {}) => ({
    id: 5, codigoInterno: 'P5', descripcionCorta: 'Arroz', precioCompra: D(7.5), unidadMedida: { nombre: 'Pieza' }, inventario: [], proveedores: [], ...extra,
  });

  it('un producto sin inventario sale con ceros y los proveedores en orden', async () => {
    const { servicio, prisma } = armar();
    prisma.producto.findMany.mockResolvedValue([producto({ proveedores: [liga(1, 3), liga(2, 9, true), liga(3, 8, true)] })]);
    prisma.producto.count.mockResolvedValue(1);
    expect((await servicio.listar({ almacenId: 1 }, null)).data).toEqual([{
      productoId: 5, codigoInterno: 'P5', descripcion: 'Arroz', unidad: 'Pieza', precioCompra: 7.5, existencia: 0, puntoReorden: 0, existenciaMaxima: 0,
      proveedores: [
        { proveedorId: 3, razonSocial: 'Proveedor 3', preferido: true, costo: 8 },
        { proveedorId: 2, razonSocial: 'Proveedor 2', preferido: true, costo: 9 },
        { proveedorId: 1, razonSocial: 'Proveedor 1', preferido: false, costo: 3 },
      ],
    }]);
    const { include, where, orderBy } = prisma.producto.findMany.mock.calls[0][0];
    expect(where).toEqual({ estatus: 'ACTIVO', esCompuesto: false });
    expect(orderBy).toEqual([{ descripcionCorta: 'asc' }, { id: 'asc' }]);
    expect(include.proveedores.where).toEqual({ activo: true, proveedor: { estatus: 'ACTIVO' } });
    expect(include.inventario.where).toEqual({ almacenId: 1 });
  });

  it('los números salen como números', async () => {
    const { servicio, prisma } = armar();
    prisma.producto.findMany.mockResolvedValue([producto({ inventario: [{ existenciaActual: D(4.5), puntoReorden: D(6), existenciaMaxima: D(20) }] })]);
    expect((await servicio.listar({ almacenId: 1 }, null)).data[0]).toMatchObject({ existencia: 4.5, puntoReorden: 6, existenciaMaxima: 20 });
  });

  it.each([
    ['sin-proveedor' as const, { proveedores: { none: { activo: true, proveedor: { estatus: 'ACTIVO' } } } }],
    ['sin-reorden' as const, { inventario: { none: { almacenId: 1, puntoReorden: { gt: 0 } } } }],
  ])('el filtro %s va a la base, igual para la página y para el total', async (filtro, condicion) => {
    const { servicio, prisma } = armar();
    await servicio.listar({ almacenId: 1, filtro }, null);
    const where = { estatus: 'ACTIVO', esCompuesto: false, ...condicion };
    expect(prisma.producto.findMany.mock.calls[0][0].where).toEqual(where);
    expect(prisma.producto.count.mock.calls[0][0].where).toEqual(where);
  });

  it('busca por descripción o código', async () => {
    const { servicio, prisma } = armar();
    await servicio.listar({ almacenId: 1, search: 'arr' }, null);
    const campos = prisma.producto.findMany.mock.calls[0][0].where.OR.map((c: object) => Object.keys(c)[0]);
    expect(campos).toEqual(['descripcionCorta', 'codigoInterno', 'codigoBarras', 'descripcionLarga']);
  });

  it('pagina y cuenta el total', async () => {
    const { servicio, prisma } = armar();
    prisma.producto.count.mockResolvedValue(45);
    expect(await servicio.listar({ almacenId: 1, page: 3, limit: 20 }, null))
      .toMatchObject({ total: 45, page: 3, limit: 20, totalPages: 3 });
    expect(prisma.producto.findMany.mock.calls[0][0]).toMatchObject({ skip: 40, take: 20 });
  });

  it('el detalle junta proveedores y mínimos por almacén, con ceros donde no hay inventario', async () => {
    const { servicio, prisma } = armar();
    prisma.productoProveedor.findMany.mockResolvedValue([liga(1, 3), liga(2, 9, true)]);
    prisma.inventario.findMany.mockResolvedValue([{ almacenId: 2, existenciaActual: D(4), puntoReorden: D(5), existenciaMaxima: D(0) }]);
    const detalle = await servicio.detalle(5, null);
    expect(detalle.proveedores.map((p) => p.proveedorId)).toEqual([2, 1]);
    expect(detalle.almacenes).toEqual([
      { almacenId: 1, nombre: 'Almacén 1', existencia: 0, puntoReorden: 0, existenciaMaxima: 0, soloLectura: false },
      { almacenId: 2, nombre: 'Almacén 2', existencia: 4, puntoReorden: 5, existenciaMaxima: 0, soloLectura: false },
    ]);
    expect(prisma.productoProveedor.findMany.mock.calls[0][0].where)
      .toEqual({ productoId: 5, activo: true, proveedor: { estatus: 'ACTIVO' } });
  });

  const llave = { productoId_proveedorId: { productoId: 5, proveedorId: 7 } };

  it('guardar sólo «preferido» no toca el costo', async () => {
    const { servicio, prisma } = armar();
    await servicio.guardarProveedor(5, 7, { preferido: true });
    expect(prisma.productoProveedor.upsert).toHaveBeenCalledWith({
      where: llave,
      create: { productoId: 5, proveedorId: 7, ultimoCosto: 0, esPrincipal: true },
      update: { activo: true, esPrincipal: true },
    });
  });

  it('guardar sólo el costo no toca la marca de preferido', async () => {
    const { servicio, prisma } = armar();
    await servicio.guardarProveedor(5, 7, { costo: 12.5 });
    expect(prisma.productoProveedor.upsert).toHaveBeenCalledWith({
      where: llave,
      create: { productoId: 5, proveedorId: 7, ultimoCosto: 12.5, esPrincipal: false },
      update: { activo: true, ultimoCosto: 12.5 },
    });
  });

  it('antes de reactivar una liga quitada le borra la marca de preferido', async () => {
    const { servicio, prisma } = armar();
    await servicio.guardarProveedor(5, 7, {});
    expect(prisma.productoProveedor.updateMany).toHaveBeenCalledWith({
      where: { productoId: 5, proveedorId: 7, activo: false },
      data: { esPrincipal: false },
    });
    expect(prisma.productoProveedor.updateMany.mock.invocationCallOrder[0])
      .toBeLessThan(prisma.productoProveedor.upsert.mock.invocationCallOrder[0]);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('quitar desactiva la liga y le quita lo preferido, sin borrarla', async () => {
    const { servicio, prisma } = armar();
    await servicio.quitarProveedor(5, 7);
    expect(prisma.productoProveedor.updateMany).toHaveBeenCalledWith({
      where: { productoId: 5, proveedorId: 7 },
      data: { activo: false, esPrincipal: false },
    });
  });

  it('guardar mínimos no toca existencias ni costos, y crea el renglón si falta', async () => {
    const { servicio, prisma } = armar();
    await servicio.guardarMinimos(5, 1, { puntoReorden: 6, existenciaMaxima: 20 }, null);
    expect(prisma.inventario.upsert).toHaveBeenCalledWith({
      where: { productoId_almacenId: { productoId: 5, almacenId: 1 } },
      create: { productoId: 5, almacenId: 1, puntoReorden: 6, existenciaMaxima: 20 },
      update: { puntoReorden: 6, existenciaMaxima: 20 },
    });
  });
});

describe('Resurtido: rutas de /products', () => {
  let app: INestApplication;
  let url: string;
  const resurtido = {
    listar: jest.fn().mockResolvedValue({ ruta: 'listar' }),
    almacenes: jest.fn().mockResolvedValue({ ruta: 'almacenes' }),
    detalle: jest.fn().mockResolvedValue({ ruta: 'detalle' }),
    guardarProveedor: jest.fn().mockResolvedValue({}),
    quitarProveedor: jest.fn().mockResolvedValue({}),
    guardarMinimos: jest.fn().mockResolvedValue({}),
  };
  const productos = { findOne: jest.fn() };
  const pedir = (metodo: string, ruta: string, body?: object) =>
    fetch(`${url}/products/${ruta}`, { method: metodo, body: body && JSON.stringify(body), headers: { 'content-type': 'application/json' } });

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [ProductsController],
      providers: [
        { provide: ResurtidoService, useValue: resurtido },
        { provide: ProductsService, useValue: productos },
        { provide: BarcodeService, useValue: {} },
        { provide: PriceService, useValue: {} },
        { provide: PaqueteService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard).useValue({ canActivate: () => true })
      .overrideGuard(PermissionsGuard).useValue({ canActivate: () => true })
      .compile();
    app = modulo.createNestApplication();
    app.useGlobalPipes(pipe);
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
  });
  afterAll(() => app.close());

  it('«resurtido» no cae en «:id»', async () => {
    expect(await (await pedir('GET', 'resurtido?almacenId=1')).json()).toEqual({ ruta: 'listar' });
    expect(await (await pedir('GET', 'resurtido/almacenes')).json()).toEqual({ ruta: 'almacenes' });
    expect(await (await pedir('GET', '5/resurtido')).json()).toEqual({ ruta: 'detalle' });
    expect(productos.findOne).not.toHaveBeenCalled();
  });

  it('las escrituras llegan con números', async () => {
    expect((await pedir('PUT', '5/proveedores/7', { costo: 2, preferido: true })).status).toBe(200);
    expect((await pedir('DELETE', '5/proveedores/7')).status).toBe(200);
    expect((await pedir('PUT', '5/resurtido/1', { puntoReorden: 3, existenciaMaxima: 0 })).status).toBe(200);
    expect(resurtido.guardarProveedor).toHaveBeenCalledWith(5, 7, { costo: 2, preferido: true });
    expect(resurtido.quitarProveedor).toHaveBeenCalledWith(5, 7);
    expect(resurtido.guardarMinimos).toHaveBeenCalledWith(5, 1, { puntoReorden: 3, existenciaMaxima: 0 }, undefined);
  });

  it('un id o un valor mal escrito es 400 y no llega al servicio', async () => {
    jest.clearAllMocks();
    expect((await pedir('PUT', 'x/proveedores/7', {})).status).toBe(400);
    expect((await pedir('PUT', '5/resurtido/1', { puntoReorden: '', existenciaMaxima: 0 })).status).toBe(400);
    expect(resurtido.guardarProveedor).not.toHaveBeenCalled();
    expect(resurtido.guardarMinimos).not.toHaveBeenCalled();
  });

  it.each([
    ['resurtido', 'products.read', false],
    ['almacenesResurtido', 'products.read', false],
    ['resurtidoDeProducto', 'products.read', false],
    ['guardarProveedor', 'products.update', true],
    ['quitarProveedor', 'products.update', true],
    ['guardarMinimos', 'products.update', true],
  ])('%s pide %s', (metodo, permiso, auditada) => {
    const handler = (ProductsController.prototype as any)[metodo];
    expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([permiso]);
    expect(Reflect.getMetadata(AUDIT_KEY, handler)?.recursoTipo).toBe(auditada ? 'PRODUCTO' : undefined);
  });
});
