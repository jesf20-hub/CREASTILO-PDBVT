import { Logger } from '@nestjs/common';
import { aColumna, hoy, sumarDias } from '../common/utils/fechas';
import { baseFalsa, objetosAbiertos, responderIA } from '../../test/base-falsa';
import { AgenteFinanzas } from './agente-finanzas';
import { CerebroService } from './cerebro.service';
import { Agente, Contexto } from './tipos';

const ctx: Contexto = { flujoId: 1, sucursalId: 2, almacenId: 5, usuarioId: 92, parametros: { reservaMinima: 0, diasVencimiento: 30 } };
const conReserva = (reservaMinima: number): Contexto => ({ ...ctx, parametros: { reservaMinima, diasVencimiento: 30 } });

const orden = (id: number, total: number, extra: any = {}) =>
  ({ id, folio: `OC-${id}`, total, sucursalId: 2, estatus: 'BORRADOR', proveedor: { razonSocial: `Proveedor ${id}` }, ...extra });
const banco = (id: number, saldoInicial: number, extra: any = {}) => ({ id, saldoInicial, moneda: 'MXN', activa: true, sucursalId: 2, ...extra });
const mov = (cuentaBancariaId: number, tipo: string, monto: number, estatus = 'ACTIVO') => ({ cuentaBancariaId, tipo, monto, estatus });
const porPagar = (saldoPendiente: number, dias: number, extra: any = {}) =>
  ({ saldoPendiente, fechaVencimiento: aColumna(sumarDias(hoy(), dias)), sucursalId: 2, estatus: 'PENDIENTE', ...extra });
const porRecibir = (cantidad: number, recibida: number, costoUnitario: number, iva: number, o: any = {}) =>
  ({ cantidadOrdenada: cantidad, cantidadRecibida: recibida, costoUnitario, iva, orden: { sucursalId: 2, estatus: 'APROBADA', ...o } });

describe('AgenteFinanzas (ADR-017)', () => {
  const entorno = { ...process.env };
  let ia: jest.SpyInstance;
  beforeEach(() => {
    delete process.env.AGENTES_IA;
    ia = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('sin red en las pruebas'));
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => { process.env = entorno; });

  async function correr(datos: Parameters<typeof baseFalsa>[0], contexto = ctx, antesDeAplicar: (db: ReturnType<typeof baseFalsa>) => void = () => undefined) {
    const db = baseFalsa(datos);
    const agente: Agente = new AgenteFinanzas(db as any, new CerebroService());
    const ordenIds = db.ordenCompra.filas.map((o) => o.id);
    const hechos = await agente.reunir({ ordenIds }, contexto);
    const decision = await agente.decidir(hechos, contexto);
    antesDeAplicar(db);
    const resultado = await agente.aplicar(db as any, hechos, decision, contexto);
    const dictamenes = resultado.salida.dictamenes as any[];
    return { db, decision, resultado, dictamenes, cifras: dictamenes.map((d) => [d.ordenId, d.disponible, d.queda, d.dictamen]) };
  }

  describe('disponible', () => {
    it('bancos 1,000 − por pagar 300 − aprobadas sin recibir 200 = 500', async () => {
      const { cifras } = await correr({
        ordenCompra: [orden(1, 100)], cuentaBancaria: [banco(1, 1000)], cuentaPagar: [porPagar(300, 30)],
        ordenCompraDetalle: [porRecibir(2, 0, 100, 0)],
      });
      expect(cifras).toEqual([[1, 500, 400, 'FAVORABLE']]);
    });

    it('bancos: cuentas MXN activas de la sucursal o sin sucursal, con sus movimientos activos', async () => {
      const { cifras } = await correr({
        ordenCompra: [orden(1, 0)],
        cuentaBancaria: [
          banco(1, 100), banco(2, 200, { sucursalId: null }),
          banco(3, 1000, { sucursalId: 3 }), banco(4, 1000, { moneda: 'USD' }), banco(5, 1000, { activa: false }),
        ],
        movimientoBancario: [mov(1, 'DEPOSITO', 50.1), mov(2, 'RETIRO', 20.05), mov(1, 'DEPOSITO', 999, 'CANCELADO'), mov(3, 'DEPOSITO', 999)],
      });
      expect(cifras[0][1]).toBe(330.05);
    });

    it('por pagar: lo vencido o que vence en 30 días, con saldo, de la sucursal o sin sucursal', async () => {
      const { cifras } = await correr({
        ordenCompra: [orden(1, 0)], cuentaBancaria: [banco(1, 1000)],
        cuentaPagar: [
          porPagar(10, -90), porPagar(20, 30, { estatus: 'PAGADA_PARCIAL' }), porPagar(30, 0, { sucursalId: null }),
          porPagar(500, 31), porPagar(500, 5, { sucursalId: 3 }), porPagar(500, 5, { estatus: 'CANCELADA' }),
          porPagar(500, 5, { estatus: 'PAGADA_TOTAL' }), porPagar(-500, 5),
        ],
      });
      expect(cifras[0][1]).toBe(940);
    });

    it('aprobadas: sólo lo que falta por recibir, con su IVA', async () => {
      const { cifras } = await correr({
        ordenCompra: [orden(1, 0)], cuentaBancaria: [banco(1, 1000)],
        ordenCompraDetalle: [
          porRecibir(10, 4, 10, 16, { estatus: 'RECIBIDA_PARCIAL' }), // 60 + 9.60
          porRecibir(5, 8, 10, 0), // recibido de más: no suma
          porRecibir(9, 0, 10, 0, { estatus: 'PENDIENTE_APROBACION' }), porRecibir(9, 0, 10, 0, { estatus: 'RECIBIDA_TOTAL' }),
          porRecibir(9, 0, 10, 0, { sucursalId: 3 }),
        ],
      });
      expect(cifras[0][1]).toBe(930.4);
    });
  });

  describe('dictamen por reglas', () => {
    const base = () => ({ ordenCompra: [orden(1, 300), orden(2, 300)], cuentaBancaria: [banco(1, 500)] });

    it('la segunda orden ya cuenta la primera', async () => {
      const { cifras, decision } = await correr(base());
      expect(cifras).toEqual([[1, 500, 200, 'FAVORABLE'], [2, 200, -100, 'DESFAVORABLE']]);
      expect(decision.origen).toBe('REGLAS');
    });

    it('con reserva cuando queda menos que la reserva', async () => {
      const { cifras } = await correr(base(), conReserva(250));
      expect(cifras.map((x) => x[3])).toEqual(['CON_RESERVA', 'DESFAVORABLE']);
    });

    it('sin cuentas bancarias siempre es con reserva, y lo dice', async () => {
      const { dictamenes } = await correr({ ...base(), cuentaBancaria: [] });
      expect(dictamenes.map((d) => d.dictamen)).toEqual(['CON_RESERVA', 'CON_RESERVA']);
      expect(dictamenes[0].explicacion).toContain('No hay cuentas bancarias');
    });

    it('la salida lleva folio, total y la explicación con los montos', async () => {
      const { dictamenes } = await correr(base());
      expect(dictamenes[0]).toMatchObject({ ordenId: 1, folio: 'OC-1', total: 300, disponible: 500, queda: 200 });
      for (const monto of ['$500.00', '$300.00', '$200.00']) expect(dictamenes[0].explicacion).toContain(monto);
    });
  });

  describe('IA', () => {
    const base = () => ({ ordenCompra: [orden(1, 300), orden(2, 300)], cuentaBancaria: [banco(1, 1000)] });
    const respuesta = (dictamenes: any) => ({ dictamenes, explicacion: 'Viene la quincena.' });

    it('puede endurecer una orden; su texto se agrega a los montos', async () => {
      ia = responderIA(respuesta([{ ordenId: 2, dictamen: 'CON_RESERVA' }]));
      const { decision, dictamenes } = await correr(base());
      expect(decision.origen).toBe('IA');
      expect(dictamenes.map((d) => d.dictamen)).toEqual(['FAVORABLE', 'CON_RESERVA']);
      expect(dictamenes[1].explicacion).toContain('$300.00');
      for (const texto of [dictamenes[1].explicacion, decision.explicacion]) expect(texto).toContain('Comentario de la IA: Viene la quincena.');
      expect(objetosAbiertos(JSON.parse(ia.mock.calls[0][1].body).format)).toEqual([]);
    });

    it('sin cambios vale como respuesta', async () => {
      responderIA(respuesta([]));
      const { decision, dictamenes } = await correr(base());
      expect(decision.origen).toBe('IA');
      expect(dictamenes.map((d) => d.dictamen)).toEqual(['FAVORABLE', 'FAVORABLE']);
    });

    it('no puede suavizar', async () => {
      responderIA(respuesta([{ ordenId: 1, dictamen: 'FAVORABLE' }]));
      const { decision, dictamenes } = await correr(base(), conReserva(900));
      expect(dictamenes.map((d) => d.dictamen)).toEqual(['CON_RESERVA', 'CON_RESERVA']);
      expect(decision.origen).toBe('REGLAS');
    });

    it.each([
      ['una orden ajena', respuesta([{ ordenId: 9, dictamen: 'DESFAVORABLE' }])],
      ['un dictamen desconocido', respuesta([{ ordenId: 1, dictamen: 'RECHAZADA' }])],
      ['una orden repetida', respuesta([{ ordenId: 1, dictamen: 'CON_RESERVA' }, { ordenId: 1, dictamen: 'DESFAVORABLE' }])],
      ['un renglón nulo', respuesta([null])],
      ['algo que no es lista', respuesta(null)],
    ])('con %s quedan las reglas', async (_, mala) => {
      responderIA(mala);
      const { decision, dictamenes } = await correr(base());
      expect(decision.origen).toBe('REGLAS');
      expect(dictamenes.map((d) => d.dictamen)).toEqual(['FAVORABLE', 'FAVORABLE']);
    });

    it('no se llama si no queda nada que endurecer', async () => {
      ia = responderIA(respuesta([]));
      await correr({ ...base(), cuentaBancaria: [banco(1, 10)] });
      expect(ia).not.toHaveBeenCalled();
    });
  });

  describe('aplicar', () => {
    const base = () => ({ ordenCompra: [orden(1, 300), orden(2, 300)], cuentaBancaria: [banco(1, 500)] });

    it('pasa las órdenes a pendientes de autorizar y las manda a Dirección', async () => {
      const { db, resultado } = await correr(base());
      expect(db.ordenCompra.filas.map((o) => o.estatus)).toEqual(['PENDIENTE_APROBACION', 'PENDIENTE_APROBACION']);
      expect(resultado.siguiente).toEqual({ destino: 'DIRECCION', entrada: { ordenIds: [1, 2] } });
    });

    it('una orden cancelada mientras pensaba no revive, y las demás ya no la cuentan', async () => {
      const { db, resultado, cifras } = await correr(base(), ctx, (b) => { b.ordenCompra.filas[0].estatus = 'CANCELADA'; });
      expect(db.ordenCompra.filas.map((o) => o.estatus)).toEqual(['CANCELADA', 'PENDIENTE_APROBACION']);
      expect(cifras).toEqual([[2, 500, 200, 'FAVORABLE']]);
      expect(resultado.siguiente).toEqual({ destino: 'DIRECCION', entrada: { ordenIds: [2] } });
    });

    it('conserva lo que endureció la IA aunque se cancele otra orden', async () => {
      responderIA({ dictamenes: [{ ordenId: 1, dictamen: 'CON_RESERVA' }], explicacion: 'Ojo.' });
      const { cifras } = await correr(base(), ctx, (b) => { b.ordenCompra.filas[1].estatus = 'CANCELADA'; });
      expect(cifras).toEqual([[1, 500, 200, 'CON_RESERVA']]);
    });

    it('si ya no queda ninguna en borrador, no hay siguiente paso', async () => {
      const antes = await correr({ ...base(), ordenCompra: [orden(1, 300, { estatus: 'CANCELADA' })] });
      expect(antes.resultado).toMatchObject({ salida: { dictamenes: [] } });
      expect(antes.resultado.siguiente).toBeUndefined();
      const durante = await correr(base(), ctx, (b) => b.ordenCompra.filas.forEach((o) => { o.estatus = 'CANCELADA'; }));
      expect(durante.resultado.siguiente).toBeUndefined();
      expect(durante.dictamenes).toEqual([]);
    });
  });
});
