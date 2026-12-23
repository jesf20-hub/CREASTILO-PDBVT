import { Logger } from '@nestjs/common';
import { aColumna, hoy } from '../common/utils/fechas';
import { baseFalsa, objetosAbiertos, responderIA } from '../../test/base-falsa';
import { AgenteAlmacen } from './agente-almacen';
import { CerebroService } from './cerebro.service';
import { Agente, Contexto } from './tipos';

const ctx: Contexto = { flujoId: 1, sucursalId: 2, almacenId: 5, usuarioId: 90, parametros: { diasEspera: 7, maximoProductos: 50 } };
const haceDias = (n: number) => new Date(Date.now() - n * 86_400_000);

/** Existencia: punto de reorden 10 y máxima 30, salvo que se diga otra cosa. */
const inv = (productoId: number, actual: number, extra: any = {}) => ({
  id: productoId, productoId, almacenId: 5, existenciaActual: actual, existenciaComprometida: 0, puntoReorden: 10, existenciaMaxima: 30,
  producto: { id: productoId, descripcionCorta: `Producto ${productoId}`, estatus: 'ACTIVO', esCompuesto: false }, ...extra,
});
const enOrden = (productoId: number, estatus: string, ordenada: number, recibida = 0, orden: any = {}) => ({
  productoId, cantidadOrdenada: ordenada, cantidadRecibida: recibida,
  orden: { almacenDestinoId: 5, estatus, updatedAt: new Date(), creadoPorUsr: { username: 'otro' }, ...orden },
});

describe('AgenteAlmacen (ADR-017)', () => {
  const entorno = { ...process.env };
  let ia: jest.SpyInstance;
  beforeEach(() => {
    delete process.env.AGENTES_IA;
    ia = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('sin red en las pruebas'));
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => { process.env = entorno; });

  async function correr(datos: Parameters<typeof baseFalsa>[0], contexto = ctx) {
    const db = baseFalsa(datos);
    const agente: Agente = new AgenteAlmacen(db as any, new CerebroService());
    const hechos = await agente.reunir({}, contexto);
    const decision = await agente.decidir(hechos, contexto);
    const resultado = await agente.aplicar(db as any, hechos, decision, contexto);
    const pedidos = Object.fromEntries((db.solicitudCompra.filas[0]?.detalles?.create ?? []).map((d: any) => [d.productoId, d.cantidadSolicitada]));
    return { db, hechos, decision, resultado, pedidos };
  }

  describe('candidatos', () => {
    it('un paquete no se pide: no tiene existencia propia (ADR-018)', async () => {
      const paquete = inv(2, 0, { producto: { id: 2, descripcionCorta: 'Paquete', estatus: 'ACTIVO', esCompuesto: true } });
      expect(Object.keys((await correr({ inventario: [inv(1, 0), paquete] })).pedidos)).toEqual(['1']);
    });

    it('incluye un producto en cero y omite el que está arriba del punto de reorden', async () => {
      const { pedidos } = await correr({ inventario: [inv(1, 0), inv(2, 11), inv(3, 10)] });
      expect(pedidos).toEqual({ 1: 30, 3: 20 });
    });

    it('sólo ve su almacén, productos activos y con punto de reorden', async () => {
      const { pedidos } = await correr({
        inventario: [
          inv(1, 0), inv(2, 0, { almacenId: 6 }), inv(3, 0, { puntoReorden: 0 }),
          inv(4, 0, { producto: { id: 4, descripcionCorta: 'Baja', estatus: 'INACTIVO' } }),
        ],
      });
      expect(Object.keys(pedidos)).toEqual(['1']);
    });

    it('descuenta lo que falta por recibir de las órdenes abiertas del almacén', async () => {
      const { pedidos } = await correr({
        inventario: [inv(1, 0), inv(2, 0), inv(3, 0), inv(4, 0)],
        ordenCompraDetalle: [
          enOrden(1, 'BORRADOR', 2), enOrden(1, 'PENDIENTE_APROBACION', 2), enOrden(1, 'APROBADA', 2), enOrden(1, 'RECIBIDA_PARCIAL', 5, 3),
          enOrden(2, 'APROBADA', 20),
          enOrden(3, 'CANCELADA', 20), enOrden(3, 'RECIBIDA_TOTAL', 20), enOrden(3, 'APROBADA', 20, 0, { almacenDestinoId: 6 }),
          enOrden(4, 'RECIBIDA_PARCIAL', 5, 8), // recibido de más: no resta
        ],
      });
      expect(pedidos).toEqual({ 1: 22, 3: 30, 4: 30 });
    });

    it('espera 7 días tras cancelarse la orden que creó el agente de Compras', async () => {
      const cancelada = (dias: number, username = 'agente-compras', extra: any = {}) =>
        ({ updatedAt: haceDias(dias), creadoPorUsr: { username }, ...extra });
      const { pedidos } = await correr({
        inventario: [inv(1, 0), inv(2, 0), inv(3, 0), inv(4, 0)],
        ordenCompraDetalle: [
          enOrden(1, 'CANCELADA', 5, 0, cancelada(3)),
          enOrden(2, 'CANCELADA', 5, 0, cancelada(8)),
          enOrden(3, 'CANCELADA', 5, 0, cancelada(3, 'maria')),
          enOrden(4, 'CANCELADA', 5, 0, cancelada(3, 'agente-compras', { almacenDestinoId: 6 })),
        ],
      });
      expect(Object.keys(pedidos)).toEqual(['2', '3', '4']);
    });

    it('espera igual tras rechazar su solicitud en Requisiciones, pero no por las que canceló el motor', async () => {
      const pedido = (productoId: number, extra: any = {}) => ({
        productoId,
        solicitud: {
          almacenDestinoId: 5, estatus: 'RECHAZADA', updatedAt: haceDias(3), solicitante: { username: 'agente-almacen' }, ordenesCompra: [], ...extra,
        },
      });
      const { hechos, pedidos } = await correr({
        inventario: [1, 2, 3, 4, 5, 6].map((id) => inv(id, 0)),
        solicitudCompraDetalle: [
          pedido(1),
          pedido(2, { updatedAt: haceDias(8) }),
          pedido(3, { estatus: 'CANCELADA' }),
          pedido(4, { solicitante: { username: 'maria' } }),
          pedido(5, { almacenDestinoId: 6 }),
          // Tuvo órdenes: la espera de cada producto la dan ellas, y éste pudo no tener proveedor
          pedido(6, { ordenesCompra: [{ id: 1 }] }),
        ],
      });
      expect(Object.keys(pedidos)).toEqual(['2', '3', '4', '5', '6']);
      expect(hechos.enEspera).toBe(1);
    });

    it('con 60 candidatos toma los 50 de menor cobertura, contando comprometido y en camino', async () => {
      // La cobertura sube con el id, salvo el 60: comprometido lo deja como el peor
      const inventario = Array.from({ length: 60 }, (_, i) => inv(i + 1, i + 1, { puntoReorden: 100, existenciaMaxima: 200 }));
      inventario[59].existenciaComprometida = 60;
      const { hechos, pedidos } = await correr({ inventario, ordenCompraDetalle: [enOrden(1, 'APROBADA', 90)] });
      expect(hechos.candidatos).toHaveLength(50);
      expect(hechos.candidatos[0].productoId).toBe(60);
      expect(Object.keys(pedidos).map(Number)).toEqual([...Array.from({ length: 49 }, (_, i) => i + 2), 60]);
    });
  });

  describe('reglas', () => {
    it('la prioridad es ALTA si algún producto no tiene existencia disponible', async () => {
      const alta = await correr({ inventario: [inv(1, 5), inv(2, 4, { existenciaComprometida: 4 })] });
      expect(alta.decision).toMatchObject({ origen: 'REGLAS', datos: { prioridad: 'ALTA' } });
      const normal = await correr({ inventario: [inv(1, 5)] });
      expect(normal.db.solicitudCompra.filas[0].prioridad).toBe('NORMAL');
      expect(normal.decision.explicacion).toContain('1 producto');
    });
  });

  describe('IA', () => {
    const datos = () => ({ inventario: [inv(1, 0), inv(2, 5)] }); // 1: 11..30, 2: 6..25
    const respuesta = (cambios: any, extra: any = {}) => ({ prioridad: 'NORMAL', cambios, explicacion: 'Se vende poco.', ...extra });

    it('puede quitar un producto, bajar la cantidad y poner la prioridad', async () => {
      responderIA(respuesta([{ productoId: 1, cantidad: 11 }, { productoId: 2, cantidad: 0 }]));
      const { decision, pedidos, db } = await correr(datos());
      expect(decision).toMatchObject({ origen: 'IA', explicacion: 'Se vende poco.' });
      expect(pedidos).toEqual({ 1: 11 });
      expect(db.solicitudCompra.filas[0].prioridad).toBe('NORMAL');
    });

    it('sin cambios vale como respuesta y deja lo sugerido', async () => {
      responderIA(respuesta([]));
      const { decision, pedidos } = await correr(datos());
      expect(decision.origen).toBe('IA');
      expect(pedidos).toEqual({ 1: 30, 2: 25 });
    });

    it('si quita todo, no se crea solicitud ni hay siguiente paso', async () => {
      responderIA(respuesta([{ productoId: 1, cantidad: 0 }, { productoId: 2, cantidad: 0 }]));
      const { decision, resultado, db } = await correr(datos());
      expect(decision.origen).toBe('IA');
      expect(db.solicitudCompra.create).not.toHaveBeenCalled();
      expect(resultado.siguiente).toBeUndefined();
    });

    it.each([
      ['un producto ajeno', respuesta([{ productoId: 99, cantidad: 5 }])],
      ['menos del mínimo', respuesta([{ productoId: 1, cantidad: 10 }])],
      ['más de lo sugerido', respuesta([{ productoId: 1, cantidad: 31 }])],
      ['una cantidad con decimales', respuesta([{ productoId: 1, cantidad: 12.5 }])],
      ['una cantidad en texto', respuesta([{ productoId: 1, cantidad: '12' }])],
      ['un producto repetido', respuesta([{ productoId: 1, cantidad: 12 }, { productoId: 1, cantidad: 13 }])],
      ['un cambio nulo', respuesta([null])],
      ['cambios que no son lista', respuesta({})],
      ['una prioridad desconocida', respuesta([], { prioridad: 'URGENTE' })],
      ['texto que no es JSON', 'pide 12 del uno'],
    ])('con %s quedan las reglas', async (_, mala) => {
      responderIA(mala);
      const { decision, pedidos } = await correr(datos());
      expect(decision.origen).toBe('REGLAS');
      expect(pedidos).toEqual({ 1: 30, 2: 25 });
    });

    it('sin candidatos no la llama, y su esquema es cerrado', async () => {
      ia = responderIA(respuesta([]));
      const { decision } = await correr({ inventario: [inv(1, 20)] });
      expect(ia).not.toHaveBeenCalled();
      expect(decision.origen).toBe('REGLAS');
      await correr(datos());
      expect(objetosAbiertos(JSON.parse(ia.mock.calls[0][1].body).format)).toEqual([]);
    });
  });

  describe('aplicar', () => {
    it('crea la solicitud pendiente, con el folio que sigue, y se la pasa a Compras', async () => {
      const anio = hoy().slice(0, 4);
      const { db, resultado } = await correr({
        inventario: [inv(1, 0)],
        solicitudCompra: [{ id: 7, folio: `SOL-${anio}-0012` }, { id: 8, folio: `SOL-${anio}-0009` }, { id: 9, folio: 'SOL-2001-0500' }],
      });
      expect(db.solicitudCompra.filas[3]).toMatchObject({
        folio: `SOL-${anio}-0013`, estatus: 'PENDIENTE_APROBACION', prioridad: 'ALTA', sucursalId: 2, almacenDestinoId: 5,
        solicitanteId: 90, fechaSolicitud: aColumna(hoy()), detalles: { create: [{ productoId: 1, cantidadSolicitada: 30 }] },
      });
      expect(resultado.siguiente).toEqual({ destino: 'COMPRAS', entrada: { solicitudId: 10 } });
      // El candado va antes de leer el último folio
      expect(db.$executeRaw.mock.calls[0][0].join('')).toContain("pg_advisory_xact_lock(hashtext('folio-agentes'))");
      expect(db.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(db.solicitudCompra.findMany.mock.invocationCallOrder[0]);
    });

    it('el folio sigue después de 9999 y no tropieza con uno capturado con otro formato', async () => {
      const prefijo = `SOL-${hoy().slice(0, 4)}-`;
      const { resultado } = await correr({
        inventario: [inv(1, 0)],
        solicitudCompra: [{ id: 1, folio: `${prefijo}9999` }, { id: 2, folio: `${prefijo}10000` }, { id: 3, folio: `${prefijo}ABC` }],
      });
      expect(resultado.salida.folio).toBe(`${prefijo}10001`);
    });

    it('sin nada nuevo que pedir dice cuántos vienen en camino y cuántos esperan', async () => {
      const cancelada = { updatedAt: haceDias(1), creadoPorUsr: { username: 'agente-compras' } };
      const { resultado, decision } = await correr({
        inventario: [inv(1, 0), inv(2, 0), inv(3, 0), inv(4, 20)],
        // El 4 viene en camino, pero de todos modos no hacía falta
        ordenCompraDetalle: [enOrden(1, 'APROBADA', 30), enOrden(2, 'BORRADOR', 30), enOrden(3, 'CANCELADA', 5, 0, cancelada), enOrden(4, 'APROBADA', 5)],
      });
      for (const texto of [resultado.resumen, decision.explicacion]) {
        expect(texto).toContain('2 productos ya vienen en camino');
        expect(texto).toContain('1 producto en espera');
      }
      expect(resultado.resumen).not.toContain('No hay nada que resurtir');
      expect((await correr({ inventario: [inv(4, 20)] })).resultado.resumen).toBe('No hay nada que resurtir');
    });

    it('sin candidatos no crea nada ni pasa tarea', async () => {
      const { db, resultado } = await correr({ inventario: [inv(1, 20)] });
      expect(db.solicitudCompra.create).not.toHaveBeenCalled();
      expect(db.$executeRaw).not.toHaveBeenCalled();
      expect(resultado.siguiente).toBeUndefined();
    });
  });
});
