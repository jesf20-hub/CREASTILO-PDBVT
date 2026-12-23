import { Logger } from '@nestjs/common';
import { aColumna, hoy } from '../common/utils/fechas';
import { baseFalsa, objetosAbiertos, responderIA } from '../../test/base-falsa';
import { AgenteCompras } from './agente-compras';
import { CerebroService } from './cerebro.service';
import { Agente, Contexto } from './tipos';

const ctx: Contexto = { flujoId: 1, sucursalId: 2, almacenId: 5, usuarioId: 91, parametros: {} };

const liga = (proveedorId: number, ultimoCosto: number, extra: any = {}) => ({
  proveedorId, ultimoCosto, esPrincipal: false, activo: true,
  proveedor: { id: proveedorId, razonSocial: `Proveedor ${proveedorId}`, estatus: 'ACTIVO' }, ...extra,
});
const renglon = (productoId: number, proveedores: any[], extra: any = {}) => ({
  productoId, cantidadSolicitada: 1, cantidadAprobada: null, ...extra,
  producto: { id: productoId, descripcionCorta: `Producto ${productoId}`, estatus: 'ACTIVO', iva: 0, precioCompra: 0, proveedores, ...extra.producto },
});
const solicitud = (detalles: any[], extra: any = {}) =>
  ({ id: 40, folio: 'SOL-2026-0001', estatus: 'PENDIENTE_APROBACION', sucursalId: 2, almacenDestinoId: 5, detalles, ...extra });

/** Existencia en cero con mucho por surtir, para que no recorte lo pedido. */
const vacio = (productoId: number, extra: any = {}) => ({
  productoId, almacenId: 5, existenciaActual: 0, existenciaComprometida: 0, puntoReorden: 1000, existenciaMaxima: 0, ultimoCosto: 0,
  producto: { estatus: 'ACTIVO', descripcionCorta: `Producto ${productoId}` }, ...extra,
});

describe('AgenteCompras (ADR-017)', () => {
  const entorno = { ...process.env };
  let ia: jest.SpyInstance;
  beforeEach(() => {
    delete process.env.AGENTES_IA;
    ia = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('sin red en las pruebas'));
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => { process.env = entorno; });

  async function preparar(detalles: any[], datos: Parameters<typeof baseFalsa>[0] = {}) {
    const db = baseFalsa({ solicitudCompra: [solicitud(detalles)], inventario: detalles.map((d) => vacio(d.productoId)), ...datos });
    const agente: Agente = new AgenteCompras(db as any, new CerebroService());
    const hechos = await agente.reunir({ solicitudId: 40 }, ctx);
    const decision = await agente.decidir(hechos, ctx);
    return { db, hechos, decision, aplicar: () => agente.aplicar(db as any, hechos, decision, ctx) };
  }
  async function correr(...args: Parameters<typeof preparar>) {
    const { aplicar, ...resto } = await preparar(...args);
    const resultado = await aplicar();
    const ordenes = resto.db.ordenCompra.filas.filter((o) => o.solicitudId === 40);
    /** producto → [proveedor, costo] */
    const compra = Object.fromEntries(ordenes.flatMap((o) => o.detalles.create.map((d: any) => [d.productoId, [o.proveedorId, d.costoUnitario]])));
    return { ...resto, resultado, ordenes, compra };
  }

  describe('proveedor por reglas', () => {
    it('elige el principal aunque haya uno más barato', async () => {
      const { compra, decision } = await correr([renglon(1, [liga(10, 5), liga(11, 8, { esPrincipal: true })])]);
      expect(compra).toEqual({ 1: [11, 8] });
      expect(decision.origen).toBe('REGLAS');
    });

    it('sin principal elige el más barato de los que tienen costo propio', async () => {
      const { compra } = await correr([renglon(1, [liga(9, 0), liga(10, 8), liga(11, 5)], { producto: { precioCompra: 3 } })]);
      expect(compra).toEqual({ 1: [11, 5] });
    });

    it('ignora la liga o el proveedor inactivos', async () => {
      const inactivo = { id: 11, razonSocial: 'Cerrado', estatus: 'INACTIVO' };
      const { compra } = await correr([
        renglon(1, [liga(10, 1, { activo: false, esPrincipal: true }), liga(11, 2, { proveedor: inactivo }), liga(12, 9)]),
      ]);
      expect(compra).toEqual({ 1: [12, 9] });
    });
  });

  it('costo en cascada: proveedor, inventario del almacén, precio de compra', async () => {
    const { compra } = await correr(
      [
        renglon(1, [liga(10, 5)], { producto: { precioCompra: 7 } }),
        renglon(2, [liga(10, 0)], { producto: { precioCompra: 7 } }),
        renglon(3, [liga(10, 0)], { producto: { precioCompra: 7 } }),
      ],
      { inventario: [
        vacio(1, { ultimoCosto: 6 }), vacio(2, { ultimoCosto: 6 }), vacio(3), vacio(3, { almacenId: 6, ultimoCosto: 99 }),
      ] },
    );
    expect(compra).toEqual({ 1: [10, 5], 2: [10, 6], 3: [10, 7] });
  });

  describe('vuelve a mirar existencias y lo que viene en camino', () => {
    const enCamino = (productoId: number, cantidad: number, orden: any = {}) =>
      ({ productoId, cantidadOrdenada: cantidad, cantidadRecibida: 0, orden: { almacenDestinoId: 5, estatus: 'PENDIENTE_APROBACION', ...orden } });
    /** Punto de reorden 10 y máxima 30. */
    const inv = (productoId: number, existenciaActual: number) => vacio(productoId, { existenciaActual, puntoReorden: 10, existenciaMaxima: 30 });
    const pide = (productoId: number, cantidadSolicitada: number, extra: any = {}) => renglon(productoId, [liga(10, 5)], { cantidadSolicitada, ...extra });
    const cantidades = (ordenes: any[]) => Object.fromEntries(ordenes.flatMap((o) => o.detalles.create.map((d: any) => [d.productoId, d.cantidadOrdenada])));

    it('quita lo que ya no hace falta, baja lo que sobra, nunca sube y lo dice', async () => {
      const { ordenes, decision } = await correr([pide(1, 30), pide(2, 30), pide(3, 30), pide(4, 12)], {
        inventario: [inv(1, 0), inv(2, 0), inv(3, 11), inv(4, 0)],
        ordenCompraDetalle: [enCamino(1, 30), enCamino(2, 5)], // la capturaron a mano durante la pausa
      });
      expect(cantidades(ordenes)).toEqual({ 2: 25, 4: 12 });
      expect(decision.explicacion).toMatch(/se quitaron 2 productos.*se bajó la cantidad de 1/);
    });

    it('si nada queda, cancela la solicitud y termina sin error', async () => {
      const { ordenes, resultado, db } = await correr([pide(1, 30)], { inventario: [inv(1, 0)], ordenCompraDetalle: [enCamino(1, 30)] });
      expect(ordenes).toEqual([]);
      expect(resultado.siguiente).toBeUndefined();
      expect(resultado.resumen).toMatch(/ya no hace falta/);
      expect(db.solicitudCompra.filas[0]).toMatchObject({ estatus: 'CANCELADA', motivoRechazo: expect.stringMatching(/^Ya no hace falta/) });
    });

    it('respeta la cantidad que aprobó una persona, y 0 lo quita', async () => {
      const { ordenes } = await correr([pide(1, 30, { cantidadAprobada: 12 }), pide(2, 30, { cantidadAprobada: 0 })], { inventario: [inv(1, 0), inv(2, 0)] });
      expect(cantidades(ordenes)).toEqual({ 1: 12 });
    });

    it('lo que ajustó se dice también cuando decide la IA', async () => {
      responderIA({ cambios: [], explicacion: 'Todo bien.' });
      const { decision } = await correr(
        [renglon(1, [liga(10, 5), liga(11, 6)], { cantidadSolicitada: 30 }), pide(2, 30)],
        { inventario: [inv(1, 0), inv(2, 11)] },
      );
      expect(decision).toMatchObject({ origen: 'IA', explicacion: expect.stringMatching(/se quitó 1 producto.*Comentario de la IA: Todo bien\./) });
    });
  });

  describe('IA', () => {
    const detalles = () => [renglon(1, [liga(10, 5, { esPrincipal: true }), liga(11, 8)]), renglon(2, [liga(12, 4)])];
    const respuesta = (cambios: any) => ({ cambios, explicacion: 'Entrega más rápido.' });

    it('puede escoger otro proveedor de la lista; el costo sale de la base', async () => {
      ia = responderIA(respuesta([{ productoId: 1, proveedorId: 11, costo: 0.01 }]));
      const { compra, decision } = await correr(detalles());
      expect(decision).toMatchObject({ origen: 'IA', explicacion: 'Entrega más rápido.' });
      expect(compra).toEqual({ 1: [11, 8], 2: [12, 4] });
      expect(objetosAbiertos(JSON.parse(ia.mock.calls[0][1].body).format)).toEqual([]);
    });

    it('sin cambios vale como respuesta', async () => {
      responderIA(respuesta([]));
      const { compra, decision } = await correr(detalles());
      expect(decision.origen).toBe('IA');
      expect(compra).toEqual({ 1: [10, 5], 2: [12, 4] });
    });

    it.each([
      ['un proveedor de otro producto', respuesta([{ productoId: 1, proveedorId: 12 }])],
      ['un producto ajeno', respuesta([{ productoId: 99, proveedorId: 10 }])],
      ['un producto repetido', respuesta([{ productoId: 1, proveedorId: 11 }, { productoId: 1, proveedorId: 10 }])],
      ['un cambio nulo', respuesta([null])],
      ['cambios que no son lista', respuesta('11')],
    ])('con %s quedan las reglas', async (_, mala) => {
      responderIA(mala);
      const { compra, decision } = await correr(detalles());
      expect(decision.origen).toBe('REGLAS');
      expect(compra).toEqual({ 1: [10, 5], 2: [12, 4] });
    });

    it('puede rescatar un producto cuyo principal no tiene costo, y no se le ofrecen opciones sin costo', async () => {
      const sinCosto = () => [renglon(1, [liga(10, 0, { esPrincipal: true }), liga(11, 8), liga(12, 0)])];
      expect((await correr(sinCosto())).resultado.salida.sinCosto).toHaveLength(1);
      responderIA(respuesta([{ productoId: 1, proveedorId: 11 }]));
      expect((await correr(sinCosto())).compra).toEqual({ 1: [11, 8] });
      responderIA(respuesta([{ productoId: 1, proveedorId: 12 }]));
      expect((await correr(sinCosto())).decision.origen).toBe('REGLAS');
    });

    it('le dice ya calculado cuál es el más barato, primero entre los que tienen costo propio', async () => {
      ia = responderIA(respuesta([]));
      await correr([
        renglon(1, [liga(10, 9, { esPrincipal: true }), liga(11, 8), liga(12, 0)], { producto: { precioCompra: 3 } }),
        renglon(2, [liga(10, 0, { esPrincipal: true }), liga(11, 0)], { producto: { precioCompra: 3 } }),
      ]);
      const { productos } = JSON.parse(JSON.parse(ia.mock.calls[0][1].body).messages[1].content);
      expect(productos.map((x: any) => x.proveedorMasBaratoId)).toEqual([11, 10]);
    });

    it('no se llama si cada producto tiene un solo proveedor', async () => {
      ia = responderIA(respuesta([]));
      const { decision } = await correr([renglon(1, [liga(10, 5)]), renglon(2, [])]);
      expect(ia).not.toHaveBeenCalled();
      expect(decision.origen).toBe('REGLAS');
    });
  });

  describe('aplicar', () => {
    it('separa los productos sin proveedor y sin costo, y ordena lo demás', async () => {
      const { compra, resultado, db } = await correr([renglon(1, [liga(10, 5)]), renglon(2, []), renglon(3, [liga(10, 0)])]);
      expect(compra).toEqual({ 1: [10, 5] });
      expect(resultado.salida).toEqual({
        ordenIds: [1],
        sinProveedor: [{ productoId: 2, descripcion: 'Producto 2' }],
        sinCosto: [{ productoId: 3, descripcion: 'Producto 3' }],
      });
      expect(db.solicitudCompra.filas[0].estatus).toBe('PENDIENTE_APROBACION');
    });

    it('sin renglones que pedir cancela la solicitud, no crea órdenes ni pasa tarea', async () => {
      const { ordenes, resultado, db } = await correr([renglon(2, []), renglon(3, [liga(10, 0)])]);
      expect(ordenes).toEqual([]);
      expect(resultado.siguiente).toBeUndefined();
      expect(resultado.salida).toMatchObject({ ordenIds: [], sinProveedor: [{ productoId: 2 }], sinCosto: [{ productoId: 3 }] });
      expect(db.solicitudCompra.filas[0]).toMatchObject({ estatus: 'CANCELADA', motivoRechazo: 'No se pudo pedir: 1 sin proveedor, 1 sin costo' });
      expect(resultado.resumen).toMatch(/no se pudo pedir ningún producto.*1 sin proveedor, 1 sin costo/);
    });

    it('crea un borrador por proveedor, con folios seguidos, y los pasa a Finanzas', async () => {
      const prefijo = `OC-${hoy().slice(0, 4)}${hoy().slice(5, 7)}-`;
      const { ordenes, resultado } = await correr(
        [renglon(1, [liga(10, 5)]), renglon(2, [liga(11, 6)]), renglon(3, [liga(10, 7)])],
        { ordenCompra: [{ id: 30, folio: `${prefijo}000041` }] },
      );
      expect(ordenes.map((o) => [o.folio, o.proveedorId, o.detalles.create.length])).toEqual([[`${prefijo}000042`, 10, 2], [`${prefijo}000043`, 11, 1]]);
      for (const o of ordenes) {
        expect(o).toMatchObject({
          estatus: 'BORRADOR', solicitudId: 40, creadoPor: 91, sucursalId: 2, almacenDestinoId: 5, fechaOrden: aColumna(hoy()),
        });
      }
      expect(resultado.siguiente).toEqual({ destino: 'FINANZAS', entrada: { ordenIds: [31, 32] } });
    });

    it('usa el IVA de cada producto, y 0 es 0', async () => {
      const { ordenes } = await correr([
        renglon(1, [liga(10, 50)], { cantidadSolicitada: 2 }),
        renglon(2, [liga(10, 100)], { producto: { iva: 16 } }),
      ]);
      expect(ordenes[0]).toMatchObject({ subtotal: 200, iva: 16, total: 216 });
      expect(ordenes[0].detalles.create).toEqual([
        { productoId: 1, cantidadOrdenada: 2, costoUnitario: 50, iva: 0, subtotal: 100, total: 100 },
        { productoId: 2, cantidadOrdenada: 1, costoUnitario: 100, iva: 16, subtotal: 100, total: 116 },
      ]);
    });

    it('con costos de 4 decimales redondea por renglón y la orden suma sus renglones', async () => {
      const { ordenes } = await correr([1, 2, 3].map((id) => renglon(id, [liga(10, 1.005)], { producto: { iva: 16 } })));
      // 1.005 → 1.01 (en punto flotante daría 1.00); IVA 0.1616 → 0.16
      expect(ordenes[0].detalles.create.map((d: any) => [d.costoUnitario, d.subtotal, d.total])).toEqual(Array(3).fill([1.005, 1.01, 1.17]));
      expect(ordenes[0]).toMatchObject({ subtotal: 3.03, iva: 0.48, total: 3.51 });
    });

    it.each(['RECHAZADA', 'CANCELADA'])('si la solicitud queda %s mientras se decide, termina sin órdenes ni error', async (estatus) => {
      for (const detalles of [[renglon(1, [liga(10, 5)])], [renglon(1, [])]]) {
        const { db, aplicar } = await preparar(detalles);
        Object.assign(db.solicitudCompra.filas[0], { estatus, motivoRechazo: 'Ya compré' });
        const resultado = await aplicar();
        expect(resultado).toMatchObject({ resumen: expect.stringContaining(estatus.toLowerCase()), explicacion: expect.stringContaining('Ya compré') });
        expect(resultado.siguiente).toBeUndefined();
        expect(db.ordenCompra.create).not.toHaveBeenCalled();
        expect(db.solicitudCompra.filas[0].estatus).toBe(estatus);
      }
    });

    it('si se aprueba mientras se decide, compra igual', async () => {
      const { db, aplicar } = await preparar([renglon(1, [liga(10, 5)])]);
      db.solicitudCompra.filas[0].estatus = 'APROBADA';
      expect((await aplicar()).siguiente).toBeDefined();
      expect(db.solicitudCompra.filas[0].estatus).toBe('APROBADA');
    });
  });

  it('acepta una solicitud ya aprobada en Requisiciones', async () => {
    const { compra } = await correr([renglon(1, [liga(10, 5)])], { solicitudCompra: [solicitud([renglon(1, [liga(10, 5)])], { estatus: 'APROBADA' })] });
    expect(compra).toEqual({ 1: [10, 5] });
  });

  it.each(['RECHAZADA', 'CANCELADA'])('con la solicitud %s termina sin error, sin preguntar a la IA', async (estatus) => {
    ia = responderIA({ cambios: [], explicacion: 'x' });
    const { resultado, ordenes } = await correr([], { solicitudCompra: [solicitud([renglon(1, [liga(10, 5), liga(11, 6)])], { estatus })] });
    expect(resultado.resumen).toContain(estatus.toLowerCase());
    expect(resultado.siguiente).toBeUndefined();
    expect(ordenes).toEqual([]);
    expect(ia).not.toHaveBeenCalled();
  });

  it('reunir falla si la solicitud no existe o es un borrador', async () => {
    const agente = new AgenteCompras(baseFalsa({ solicitudCompra: [solicitud([], { estatus: 'BORRADOR' })] }) as any, new CerebroService());
    await expect(agente.reunir({ solicitudId: 40 }, ctx)).rejects.toThrow('no está pendiente');
    await expect(agente.reunir({ solicitudId: 41 }, ctx)).rejects.toThrow('no existe');
  });

  it('deja fuera, y lo dice, un producto dado de baja después de pedirlo', async () => {
    const { compra, resultado } = await correr([renglon(1, [liga(10, 5)]), renglon(2, [liga(10, 5)], { producto: { estatus: 'INACTIVO' } })]);
    expect(Object.keys(compra)).toEqual(['1']);
    expect(resultado.resumen).toContain('1 dado de baja');
  });
});
