import { BadRequestException, Logger } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { baseFalsa } from '../../test/base-falsa';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { PurchasesService } from '../purchases/purchases.service';
import { SolicitudesCompraService } from '../solicitudes-compra/solicitudes-compra.service';
import { AgenteAlmacen } from './agente-almacen';
import { AgenteCompras } from './agente-compras';
import { AgenteFinanzas } from './agente-finanzas';
import { AgentesService } from './agentes.service';
import { CerebroService } from './cerebro.service';
import { MotorService } from './motor.service';

// El motor y los tres agentes reales, con Requisiciones, Órdenes y el mapa, sobre una misma base (ADR-017).

const USUARIOS: Record<number, string> = { 3: 'maria', 90: 'agente-almacen', 91: 'agente-compras', 92: 'agente-finanzas' };
const vista = (get: () => unknown) => ({ get, enumerable: true, configurable: true });

/** Dos productos en cero (reorden 10, máxima 30): el 1 lo vende el proveedor 10 y el 2, el 11. */
function montar() {
  const producto = (id: number, proveedorId: number) => ({
    id, descripcionCorta: `Producto ${id}`, estatus: 'ACTIVO', esCompuesto: false, iva: 0, precioCompra: 0,
    proveedores: [{ proveedorId, ultimoCosto: 5, esPrincipal: true, activo: true, proveedor: { razonSocial: `Proveedor ${proveedorId}`, estatus: 'ACTIVO' } }],
  });
  const productos = [producto(1, 10), producto(2, 11)];
  const nodo = (clave: string, usuarioId: number | null, parametros = {}) =>
    ({ clave, nombre: clave, tieneAgente: !!usuarioId, activo: !!usuarioId, usuarioId, parametros });
  const db: any = baseFalsa({
    almacen: [{ id: 5, sucursalId: 2, nombre: 'Bodega', activo: true, tipo: 'PRINCIPAL', sucursal: { activo: true, nombre: 'Matriz' } }],
    inventario: productos.map((p) => ({
      productoId: p.id, almacenId: 5, existenciaActual: 0, existenciaComprometida: 0, puntoReorden: 10, existenciaMaxima: 30, ultimoCosto: 0, producto: p,
    })),
    cuentaBancaria: [{ id: 1, saldoInicial: 10_000, moneda: 'MXN', activa: true, sucursalId: 2 }],
    agenteDepartamento: [nodo('ALMACEN', 90, { diasEspera: 7 }), nodo('COMPRAS', 91), nodo('FINANZAS', 92), nodo('DIRECCION', null)],
    agenteConexion: [['ALMACEN', 'COMPRAS'], ['COMPRAS', 'FINANZAS'], ['FINANZAS', 'DIRECCION']].map(([origen, destino]) => ({ origen, destino, activa: true })),
  });
  db.$queryRaw = jest.fn(async (sql: any, x: any) =>
    (sql.join('').includes('agentes_departamentos') ? db.agenteDepartamento.filas.filter((f: any) => f.clave === x) : []));

  // Las tareas ven su flujo
  const crearTarea = db.agenteTarea.create.getMockImplementation();
  db.agenteTarea.create.mockImplementation(async (q: any) => {
    const fila = await crearTarea(q);
    return Object.defineProperty(fila, 'flujo', vista(() => db.agenteFlujo.filas.find((f: any) => f.id === fila.flujoId)));
  });
  const crearPaso = db.agenteBitacora.create.getMockImplementation();
  db.agenteBitacora.create.mockImplementation(async (q: any) => {
    const fila = await crearPaso(q);
    return Object.defineProperty(fila, 'flujo', vista(() => db.agenteFlujo.filas.find((f: any) => f.id === fila.flujoId)));
  });
  const crearFlujo = db.agenteFlujo.create.getMockImplementation();
  db.agenteFlujo.create.mockImplementation(async (q: any) => {
    const fila = await crearFlujo(q);
    return Object.defineProperty(fila, 'tareas', vista(() => db.agenteTarea.filas.filter((t: any) => t.flujoId === fila.id)));
  });

  // Los renglones que se crean anidados también van a su tabla, y ven el estado actual de su documento
  const anidar = (tabla: string, detalle: string, padre: string, autor: string, campoAutor: string) => {
    const crear = db[tabla].create.getMockImplementation();
    db[tabla].create.mockImplementation(async ({ data }: any) => {
      const { detalles, ...resto } = data;
      const { id } = await crear({
        data: {
          updatedAt: new Date(), proveedor: { razonSocial: 'P' }, almacenDestino: { nombre: 'Bodega' }, [autor]: { username: USUARIOS[data[campoAutor]] }, ...resto,
        },
      });
      const fila = () => db[tabla].filas.find((f: any) => f.id === id);
      fila().detalles = detalles.create.map((d: any) => ({ cantidadRecibida: 0, ...d, producto: productos.find((p) => p.id === d.productoId) }));
      if (tabla === 'solicitudCompra') {
        Object.defineProperty(fila(), 'ordenesCompra', vista(() => db.ordenCompra.filas.filter((o: any) => o.solicitudId === id)));
      }
      for (const d of fila().detalles) db[detalle].filas.push(Object.defineProperty({ ...d }, padre, vista(fila)));
      return { ...fila() };
    });
  };
  anidar('solicitudCompra', 'solicitudCompraDetalle', 'solicitud', 'solicitante', 'solicitanteId');
  anidar('ordenCompra', 'ordenCompraDetalle', 'orden', 'creadoPorUsr', 'creadoPor');

  const cerebro = new CerebroService();
  const finanzas = new AgenteFinanzas(db, cerebro);
  const motor = new MotorService(db, new SchedulerRegistry(), new AgenteAlmacen(db, cerebro), new AgenteCompras(db), finanzas);
  const tenant = new TenantScopeService(db);
  const activo = (clave: string, si: boolean) => { db.agenteDepartamento.filas.find((n: any) => n.clave === clave).activo = si; };
  /** Revisa el almacén y vacía la cola; dice cómo quedó el flujo. */
  const revisar = async () => {
    const { flujoId } = await motor.iniciar({ almacenId: 5, iniciadoPorId: 3 });
    await motor.procesarPendientes();
    return db.agenteFlujo.filas.find((f: any) => f.id === flujoId);
  };
  const vivas = () => db.ordenCompra.filas.filter((o: any) => o.estatus !== 'CANCELADA');
  return {
    db, motor, finanzas, activo, revisar, vivas,
    requisiciones: new SolicitudesCompraService(db),
    ordenes: new PurchasesService(db, tenant),
    agentes: new AgentesService(db, tenant, motor),
  };
}

describe('flujo completo con Requisiciones y Órdenes (ADR-017)', () => {
  const entorno = { ...process.env };
  beforeEach(() => {
    delete process.env.ERP_MODO;
    delete process.env.AGENTES_IA;
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    process.env = { ...entorno };
  });
  const ultima = (db: any) => db.agenteBitacora.filas[db.agenteBitacora.filas.length - 1];

  it('una compra a mano mientras Compras está en pausa no se duplica', async () => {
    const { activo, revisar, motor, db, ordenes, vivas } = montar();
    activo('COMPRAS', false);
    expect((await revisar()).estatus).toBe('EN_CURSO');
    await ordenes.createOrder({ sucursalId: 2, proveedorId: 10, almacenDestinoId: 5, items: [{ productoId: 1, cantidad: 30, costoUnitario: 5, iva: 0 }] } as any, 3);
    activo('COMPRAS', true);
    await motor.procesarPendientes();
    expect(vivas().map((o: any) => [o.creadoPor, o.detalles.map((d: any) => [d.productoId, d.cantidadOrdenada])])).toEqual([[3, [[1, 30]]], [91, [[2, 30]]]]);
    expect(db.agenteFlujo.filas[0].estatus).toBe('ESPERANDO_AUTORIZACION');
    expect(db.agenteBitacora.filas[1].explicacion).toContain('se quitó 1 producto');
  });

  it('aprobar la solicitud antes de que Compras la vea no estorba', async () => {
    const { activo, revisar, motor, db, requisiciones, vivas } = montar();
    activo('COMPRAS', false);
    await revisar();
    await requisiciones.approve(1, 3);
    activo('COMPRAS', true);
    await motor.procesarPendientes();
    expect(db.agenteFlujo.filas[0].estatus).toBe('ESPERANDO_AUTORIZACION');
    expect(vivas()).toHaveLength(2);
  });

  it('rechazarla antes de las órdenes termina el flujo sin error y sus productos esperan', async () => {
    const { activo, revisar, motor, db, requisiciones, vivas } = montar();
    activo('COMPRAS', false);
    await revisar();
    await requisiciones.reject(1, 'Todavía hay');
    activo('COMPRAS', true);
    await motor.procesarPendientes();
    expect(db.agenteFlujo.filas[0].estatus).toBe('SIN_NOVEDAD');
    expect(db.agenteTarea.filas[1]).toMatchObject({ estatus: 'TERMINADA', intentos: 1, error: null });
    expect(ultima(db)).toMatchObject({ accion: expect.stringContaining('rechazada'), explicacion: expect.stringContaining('Todavía hay'), origen: 'REGLAS' });
    expect(vivas()).toEqual([]);

    await revisar();
    expect(db.solicitudCompra.filas).toHaveLength(1);
    expect(ultima(db).accion).toContain('2 productos en espera');
    db.solicitudCompra.filas[0].updatedAt = new Date(Date.now() - 8 * 86_400_000);
    await revisar();
    expect(db.solicitudCompra.filas).toHaveLength(2);
  });

  it('rechazarla con órdenes vivas se bloquea, y la de una persona no cambia', async () => {
    const { revisar, db, requisiciones, ordenes } = montar();
    await revisar();
    await expect(requisiciones.reject(1, 'No')).rejects.toThrow(/autoriza o rechaza sus órdenes/);
    expect(db.solicitudCompra.filas[0].estatus).toBe('PENDIENTE_APROBACION');
    // Con candado: Compras aparta la misma fila antes de crear órdenes
    const consultas = db.$queryRaw.mock.calls.map((x: any) => x[0].join('?'));
    expect(consultas[consultas.length - 1]).toContain('FROM solicitudes_compra WHERE id = ? FOR UPDATE');

    const { id } = await db.solicitudCompra.create({ data: { folio: 'SOL-M', solicitanteId: 3, estatus: 'PENDIENTE_APROBACION', detalles: { create: [] } } });
    await db.ordenCompra.create({ data: { solicitudId: id, creadoPor: 3, estatus: 'APROBADA', detalles: { create: [] } } });
    expect(await requisiciones.reject(id, 'No')).toMatchObject({ estatus: 'RECHAZADA', motivoRechazo: 'No' });

    for (const o of db.ordenCompra.filas.filter((x: any) => x.solicitudId === 1)) await ordenes.cancelOrder(o.id, 'Caro', 3);
    expect(db.solicitudCompra.filas[0].estatus).toBe('RECHAZADA');
    await expect(requisiciones.reject(1, 'No')).rejects.toThrow(BadRequestException);
  });

  it('aprobar no revive una solicitud que Compras canceló al mismo tiempo', async () => {
    const { activo, revisar, db, requisiciones } = montar();
    activo('COMPRAS', false);
    await revisar();
    const leer = db.solicitudCompra.findUnique.getMockImplementation();
    db.solicitudCompra.findUnique.mockImplementationOnce(async (q: any) => {
      const leida = await leer(q);
      db.solicitudCompra.filas[0].estatus = 'CANCELADA';
      return leida;
    });
    await expect(requisiciones.approve(1, 3)).rejects.toThrow(BadRequestException);
    expect(db.solicitudCompra.filas[0].estatus).toBe('CANCELADA');
  });

  it('un error de Finanzas se sigue viendo tras otro flujo mientras haya borradores, y Reintentar lo arregla', async () => {
    const { revisar, motor, db, finanzas, agentes, vivas } = montar();
    const errores = async () => (await agentes.mapa(null)).nodos.find((n) => n.clave === 'FINANZAS').errores;
    const falla = jest.spyOn(finanzas, 'reunir').mockRejectedValue(new Error('falló'));
    await revisar();
    await motor.procesarPendientes();
    await motor.procesarPendientes();
    falla.mockRestore();
    expect(await errores()).toBe(1);

    expect((await revisar()).estatus).toBe('SIN_NOVEDAD');
    expect(await errores()).toBe(1);
    const tarea = (await agentes.detalle('FINANZAS', null)).tareas.find((t) => t.estatus === 'ERROR');
    expect(tarea.puedeReintentar).toBe(true);

    await agentes.reintentar(tarea.id, null);
    await motor.procesarPendientes();
    expect(vivas().map((o: any) => o.estatus)).toEqual(['PENDIENTE_APROBACION', 'PENDIENTE_APROBACION']);
    expect(await errores()).toBe(0);
    expect(db.agenteFlujo.filas[0].estatus).toBe('ESPERANDO_AUTORIZACION');
    expect(await agentes.porAutorizar(null)).toHaveLength(2);
  });
});
