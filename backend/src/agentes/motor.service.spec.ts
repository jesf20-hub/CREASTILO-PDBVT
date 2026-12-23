import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { ScheduleModule, SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { baseFalsa } from '../../test/base-falsa';
import { PrismaService } from '../prisma/prisma.service';
import { AgenteAlmacen } from './agente-almacen';
import { AgenteCompras } from './agente-compras';
import { AgenteFinanzas } from './agente-finanzas';
import { MotorService } from './motor.service';

const haceMinutos = (n: number) => new Date(Date.now() - n * 60_000);
const almacen = (id: number, extra: any = {}) => ({ id, sucursalId: 2, activo: true, tipo: 'PRINCIPAL', sucursal: { activo: true }, ...extra });
const nodo = (clave: string, usuarioId: number | null, extra: any = {}) => ({ clave, activo: true, usuarioId, parametros: {}, ...extra });
const conexion = (origen: string, destino: string, activa = true) => ({ origen, destino, activa });

/** Agente de mentiras: `aplicar` devuelve `resultado`. */
const agente = (departamento: string, resultado: any) => ({
  departamento,
  reunir: jest.fn().mockResolvedValue({ hechos: departamento }),
  decidir: jest.fn().mockResolvedValue({ datos: { d: departamento }, explicacion: `Porque ${departamento}`, origen: 'IA' }),
  aplicar: jest.fn().mockResolvedValue(resultado),
});

function montar(datos: Parameters<typeof baseFalsa>[0] = {}) {
  const db: any = baseFalsa({
    almacen: [almacen(5)],
    agenteDepartamento: [
      nodo('ALMACEN', 90, { parametros: { diasEspera: 7 } }), nodo('COMPRAS', 91), nodo('FINANZAS', 92), nodo('DIRECCION', null),
    ],
    agenteConexion: [conexion('ALMACEN', 'COMPRAS'), conexion('COMPRAS', 'FINANZAS'), conexion('FINANZAS', 'DIRECCION')],
    ...datos,
  });
  // Lee `activo` con candado, dentro de la transacción
  db.$queryRaw = jest.fn(async (_sql: any, clave: string) => db.agenteDepartamento.filas.filter((f: any) => f.clave === clave));
  const almacenista = agente('ALMACEN', {
    resumen: 'Solicitud SOL-1', salida: { solicitudId: 7 }, siguiente: { destino: 'COMPRAS', entrada: { solicitudId: 7 } },
  });
  const comprador = agente('COMPRAS', {
    resumen: '1 orden', salida: { ordenIds: [8] }, siguiente: { destino: 'FINANZAS', entrada: { ordenIds: [8] } },
  });
  const financiero = agente('FINANZAS', {
    resumen: 'Por autorizar: 1', salida: { dictamenes: [] }, siguiente: { destino: 'DIRECCION', entrada: { ordenIds: [8] } },
  });
  const motor = new MotorService(db, new SchedulerRegistry(), almacenista as any, comprador as any, financiero as any);
  return { db, motor, almacenista, comprador, financiero };
}

/** Un flujo en curso del almacén 5 con una sola tarea. */
const conTarea = (tarea: any = {}, otros: any = {}) =>
  montar({
    agenteFlujo: [{ id: 1, sucursalId: 2, almacenId: 5, estatus: 'EN_CURSO' }],
    agenteTarea: [{ id: 1, flujoId: 1, departamento: 'ALMACEN', estatus: 'PENDIENTE', entrada: {}, intentos: 0, tomadaAt: null, ...tarea }],
    ...otros,
  });

describe('MotorService (ADR-017)', () => {
  const entorno = { ...process.env };
  let errores: jest.SpyInstance;
  beforeEach(() => {
    delete process.env.ERP_MODO;
    errores = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    process.env = { ...entorno };
  });

  describe('iniciar', () => {
    it('crea el flujo y la tarea de Almacén, con el candado del almacén antes de leer', async () => {
      const { db, motor } = montar();
      expect(await motor.iniciar({ almacenId: 5, iniciadoPorId: 3 })).toEqual({ flujoId: 1, nuevo: true, departamento: 'ALMACEN' });
      expect(db.agenteFlujo.filas).toEqual([expect.objectContaining({ sucursalId: 2, almacenId: 5, iniciadoPorId: 3, estatus: 'EN_CURSO' })]);
      expect(db.agenteTarea.filas).toEqual([expect.objectContaining({ flujoId: 1, departamento: 'ALMACEN', entrada: {}, estatus: 'PENDIENTE' })]);
      const [sql, ...valores] = db.$executeRaw.mock.calls[0];
      expect(sql.join('?')).toContain('pg_advisory_xact_lock(7017, ?');
      expect(valores).toEqual([5]);
      expect(db.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(db.agenteFlujo.findFirst.mock.invocationCallOrder[0]);
    });

    it('dos veces con el flujo en curso devuelve el mismo', async () => {
      const { db, motor } = montar();
      await motor.iniciar({ almacenId: 5, iniciadoPorId: 3 });
      expect(await motor.iniciar({ almacenId: 5, iniciadoPorId: 4 })).toEqual({ flujoId: 1, nuevo: false, departamento: 'ALMACEN' });
      expect(db.agenteTarea.filas).toHaveLength(1);
    });

    it('dice en qué departamento va el flujo en curso', async () => {
      const { motor, db } = montar();
      db.agenteDepartamento.filas[1].activo = false;
      await motor.iniciar({ almacenId: 5, iniciadoPorId: 3 });
      await motor.procesarPendientes();
      expect(await motor.iniciar({ almacenId: 5, iniciadoPorId: 4 })).toEqual({ flujoId: 1, nuevo: false, departamento: 'COMPRAS' });
    });

    it('un flujo terminado o de otro almacén no estorba', async () => {
      const { motor } = montar({
        agenteFlujo: [{ id: 1, almacenId: 5, estatus: 'ESPERANDO_AUTORIZACION' }, { id: 2, almacenId: 6, estatus: 'EN_CURSO' }],
      });
      expect(await motor.iniciar({ almacenId: 5, iniciadoPorId: null })).toMatchObject({ flujoId: 3, nuevo: true });
    });

    it('con Almacén en pausa, la tarea espera en la cola', async () => {
      const { db, motor, almacenista } = montar({ agenteDepartamento: [nodo('ALMACEN', 90, { activo: false })] });
      expect((await motor.iniciar({ almacenId: 5, iniciadoPorId: 3 })).nuevo).toBe(true);
      expect(await motor.procesarPendientes()).toBe(0);
      expect(almacenista.reunir).not.toHaveBeenCalled();
      expect(db.agenteTarea.filas[0].estatus).toBe('PENDIENTE');
    });

    it('no corre en modo TIENDA', async () => {
      const { motor } = montar();
      process.env.ERP_MODO = 'TIENDA';
      await expect(motor.iniciar({ almacenId: 5, iniciadoPorId: 3 })).rejects.toThrow(BadRequestException);
    });

    it.each([
      ['de una sucursal con servidor propio', { sucursalSync: [{ sucursalId: 2, activo: true }] }],
      ['inactivo', { almacen: [almacen(5, { activo: false })] }],
      ['de una sucursal inactiva', { almacen: [almacen(5, { sucursal: { activo: false } })] }],
      ['que es una camioneta', { almacen: [almacen(5, { tipo: 'VEHICULO' })] }],
    ])('rechaza un almacén %s', async (_caso, datos: any) => {
      const { db, motor } = montar(datos);
      await expect(motor.iniciar({ almacenId: 5, iniciadoPorId: 3 })).rejects.toThrow(BadRequestException);
      expect(db.agenteFlujo.filas).toEqual([]);
    });

    describe('las solicitudes que dejó un flujo en ERROR', () => {
      const flujo = (id: number, solicitudId: number, estatus = 'ERROR', almacenId = 5) => ({ id, sucursalId: 2, almacenId, estatus, solicitudId });
      const solicitud = (id: number, estatus = 'PENDIENTE_APROBACION') => ({ id, estatus, motivoRechazo: null });
      const estados = (db: any) => db.solicitudCompra.filas.map((x: any) => x.estatus);

      it('se cancelan al empezar otro, si no tienen órdenes vivas', async () => {
        const { db, motor } = montar({
          agenteFlujo: [flujo(1, 71), flujo(2, 72)],
          solicitudCompra: [solicitud(71), solicitud(72, 'APROBADA')],
          ordenCompra: [{ id: 1, solicitudId: 72, estatus: 'CANCELADA' }],
        });
        await motor.iniciar({ almacenId: 5, iniciadoPorId: 3 });
        expect(estados(db)).toEqual(['CANCELADA', 'CANCELADA']);
        expect(db.solicitudCompra.filas[0].motivoRechazo).toMatch(/revisión nueva/);
      });

      it('no se tocan con una orden viva, ya rechazadas, capturadas a mano, de otro flujo o de otro almacén', async () => {
        const { db, motor } = montar({
          agenteFlujo: [flujo(1, 71), flujo(2, 72), flujo(3, 74, 'ESPERANDO_AUTORIZACION'), flujo(4, 75, 'ERROR', 6)],
          solicitudCompra: [solicitud(71), solicitud(72, 'RECHAZADA'), solicitud(73), solicitud(74), solicitud(75)],
          ordenCompra: [{ id: 1, solicitudId: 71, estatus: 'BORRADOR' }, { id: 2, solicitudId: 71, estatus: 'CANCELADA' }],
        });
        expect((await motor.iniciar({ almacenId: 5, iniciadoPorId: 3 })).nuevo).toBe(true);
        expect(estados(db)).toEqual(['PENDIENTE_APROBACION', 'RECHAZADA', 'PENDIENTE_APROBACION', 'PENDIENTE_APROBACION', 'PENDIENTE_APROBACION']);
      });

      it('no se tocan si no se crea un flujo nuevo', async () => {
        const { db, motor } = montar({ agenteFlujo: [flujo(1, 71), flujo(2, 72, 'EN_CURSO')], solicitudCompra: [solicitud(71)] });
        await motor.iniciar({ almacenId: 5, iniciadoPorId: 3 });
        expect(estados(db)).toEqual(['PENDIENTE_APROBACION']);
      });
    });

    it('rechaza un almacén que no existe', async () => {
      await expect(montar().motor.iniciar({ almacenId: 99, iniciadoPorId: 3 })).rejects.toThrow(NotFoundException);
    });
  });

  it('almacenesParticipantes deja fuera inactivos, camionetas y sucursales con servidor propio', async () => {
    const { motor } = montar({
      almacen: [
        almacen(1), almacen(2, { activo: false }), almacen(3, { tipo: 'VEHICULO' }), almacen(4, { sucursalId: 3 }),
        almacen(5, { sucursalId: 4 }), almacen(6, { sucursalId: 5, sucursal: { activo: false } }),
      ],
      sucursalSync: [{ sucursalId: 3, activo: true }, { sucursalId: 4, activo: false }],
    });
    expect(await motor.almacenesParticipantes()).toEqual([1, 5]);
  });

  describe('procesarPendientes', () => {
    it('recorre el grafo hasta Dirección y lo anota en la bitácora', async () => {
      const { db, motor, almacenista, comprador, financiero } = montar();
      await motor.iniciar({ almacenId: 5, iniciadoPorId: 3 });
      expect(await motor.procesarPendientes()).toBe(3);

      const ctx = { flujoId: 1, sucursalId: 2, almacenId: 5 };
      expect(almacenista.reunir).toHaveBeenCalledWith({}, { ...ctx, usuarioId: 90, parametros: { diasEspera: 7 } });
      expect(comprador.reunir).toHaveBeenCalledWith({ solicitudId: 7 }, { ...ctx, usuarioId: 91, parametros: {} });
      expect(financiero.aplicar).toHaveBeenCalledWith(db, { hechos: 'FINANZAS' }, expect.objectContaining({ datos: { d: 'FINANZAS' } }), expect.objectContaining({ usuarioId: 92 }));

      expect(db.agenteFlujo.filas).toEqual([expect.objectContaining({ estatus: 'ESPERANDO_AUTORIZACION', solicitudId: 7, terminadoAt: expect.any(Date) })]);
      expect(db.agenteTarea.filas.map((t: any) => [t.departamento, t.estatus, t.intentos])).toEqual([
        ['ALMACEN', 'TERMINADA', 1], ['COMPRAS', 'TERMINADA', 1], ['FINANZAS', 'TERMINADA', 1],
      ]);
      expect(db.agenteTarea.filas[0]).toMatchObject({ salida: { solicitudId: 7 }, terminadaAt: expect.any(Date) });
      expect(db.agenteBitacora.filas).toEqual([
        expect.objectContaining({
          flujoId: 1, departamento: 'ALMACEN', accion: 'Solicitud SOL-1', explicacion: 'Porque ALMACEN', origen: 'IA',
          datos: { solicitudId: 7 }, referenciaTipo: 'SOLICITUD_COMPRA', referenciaId: 7,
        }),
        expect.objectContaining({ departamento: 'COMPRAS', referenciaTipo: 'ORDEN_COMPRA', referenciaId: 8 }),
        expect.objectContaining({ departamento: 'FINANZAS' }),
      ]);
      expect(db.agenteBitacora.filas[2].referenciaId).toBeUndefined();
    });

    it('sin siguiente, el flujo queda SIN_NOVEDAD', async () => {
      const { db, motor, almacenista } = conTarea();
      almacenista.aplicar.mockResolvedValue({ resumen: 'No hay nada que resurtir', salida: { productos: 0 } });
      expect(await motor.procesarPendientes()).toBe(1);
      expect(db.agenteFlujo.filas[0]).toMatchObject({ estatus: 'SIN_NOVEDAD', terminadoAt: expect.any(Date) });
      expect(db.agenteTarea.filas).toHaveLength(1);
    });

    it('la bitácora respeta el largo de la columna y no señala un documento si hay varios', async () => {
      const { db, motor, comprador } = conTarea({ departamento: 'COMPRAS' }, {
        agenteDepartamento: [nodo('COMPRAS', 91), nodo('FINANZAS', 92, { activo: false })],
      });
      comprador.aplicar.mockResolvedValue({
        resumen: 'x'.repeat(300), salida: { ordenIds: [8, 9] }, siguiente: { destino: 'FINANZAS', entrada: { ordenIds: [8, 9] } },
      });
      await motor.procesarPendientes();
      const [fila] = db.agenteBitacora.filas;
      expect(fila.accion).toBe(`${'x'.repeat(254)}…`);
      expect(fila.referenciaId).toBeUndefined();
    });

    it('si otro proceso ganó la tarea, no la ejecuta', async () => {
      const { db, motor, almacenista } = conTarea();
      db.agenteTarea.updateMany.mockImplementationOnce(async () => ({ count: 0 }));
      expect(await motor.procesarPendientes()).toBe(0);
      expect(db.agenteTarea.updateMany.mock.calls[0][0].where).toMatchObject({ id: 1, estatus: 'PENDIENTE' });
      expect(almacenista.reunir).not.toHaveBeenCalled();
    });

    it('toma primero la tarea más antigua', async () => {
      const { motor, almacenista } = montar({
        agenteFlujo: [{ id: 1, almacenId: 5 }, { id: 2, almacenId: 6 }],
        agenteTarea: [9, 4].map((id, i) => ({ id, flujoId: i + 1, departamento: 'ALMACEN', estatus: 'PENDIENTE', entrada: { id }, intentos: 0 })),
      });
      almacenista.aplicar.mockResolvedValue({ resumen: 'Nada', salida: {} });
      expect(await motor.procesarPendientes()).toBe(2);
      expect(almacenista.reunir.mock.calls.map(([e]) => e.id)).toEqual([4, 9]);
    });

    it('si pausan entre decidir y aplicar, regresa a la cola sin sumar intento ni guardar nada', async () => {
      const { db, motor, almacenista } = conTarea({ intentos: 1 });
      almacenista.decidir.mockImplementation(async () => {
        db.agenteDepartamento.filas[0].activo = false;
        return { datos: {}, explicacion: '', origen: 'REGLAS' };
      });
      expect(await motor.procesarPendientes()).toBe(0);
      expect(almacenista.aplicar).not.toHaveBeenCalled();
      expect(db.agenteTarea.filas[0]).toMatchObject({ estatus: 'PENDIENTE', intentos: 1, tomadaAt: null });
      expect(db.agenteBitacora.filas).toEqual([]);
      // El candado hace que una pausa confirmada antes de aplicar siempre se vea
      expect(db.$queryRaw.mock.calls[0][0].join('?')).toMatch(/SELECT activo FROM agentes_departamentos WHERE clave = \? FOR SHARE/);
      expect(db.$transaction.mock.calls[0][1]).toEqual({ maxWait: 10_000, timeout: 30_000 });
    });

    it.each([
      ['COMPRAS', 'ALMACEN', 'apagada', [conexion('ALMACEN', 'COMPRAS', false)]],
      ['COMPRAS', 'ALMACEN', 'inexistente', []],
      ['DIRECCION', 'FINANZAS', 'apagada', [conexion('FINANZAS', 'DIRECCION', false)]],
    ])('pasar trabajo a %s desde %s con la conexión %s: ERROR sin reintentos y sin guardar nada', async (destino, departamento, _x, agenteConexion) => {
      const { db, motor, almacenista, financiero } = conTarea({ departamento }, { agenteConexion });
      const quien = departamento === 'ALMACEN' ? almacenista : financiero;
      quien.aplicar.mockImplementation(async (tx: any) => {
        await tx.solicitudCompra.create({ data: { folio: 'SOL-1' } });
        return { resumen: 'x', salida: { solicitudId: 1 }, siguiente: { destino, entrada: {} } };
      });
      expect(await motor.procesarPendientes()).toBe(0);
      expect(quien.aplicar).toHaveBeenCalledTimes(1);
      expect(db.solicitudCompra.filas).toEqual([]);
      expect(db.agenteTarea.filas).toEqual([expect.objectContaining({ estatus: 'ERROR', intentos: 1, error: expect.stringContaining(destino) })]);
      expect(db.agenteFlujo.filas[0].estatus).toBe('ERROR');
      expect(db.agenteBitacora.filas).toEqual([expect.objectContaining({ departamento, origen: 'REGLAS' })]);
    });

    it('un agente sin usuario de sistema queda en ERROR con un mensaje claro', async () => {
      const { db, motor, almacenista } = conTarea({}, { agenteDepartamento: [nodo('ALMACEN', null)] });
      await motor.procesarPendientes();
      expect(almacenista.reunir).not.toHaveBeenCalled();
      expect(db.agenteTarea.filas[0]).toMatchObject({ estatus: 'ERROR', error: expect.stringContaining('usuario de sistema') });
    });

    it('reintenta en la siguiente vuelta y al tercer error quedan en ERROR la tarea y el flujo', async () => {
      const { db, motor, almacenista } = conTarea();
      almacenista.aplicar.mockImplementation(async (tx: any) => {
        await tx.solicitudCompra.create({ data: { folio: 'SOL-1' } });
        throw new Error('La solicitud ya no está pendiente');
      });
      for (const intentos of [1, 2]) {
        expect(await motor.procesarPendientes()).toBe(0);
        expect(db.agenteTarea.filas[0]).toMatchObject({ estatus: 'PENDIENTE', intentos, tomadaAt: null, error: 'La solicitud ya no está pendiente' });
        expect(db.agenteFlujo.filas[0].estatus).toBe('EN_CURSO');
        expect(db.agenteBitacora.filas).toEqual([]);
      }
      await motor.procesarPendientes();
      expect(db.agenteTarea.filas[0]).toMatchObject({ estatus: 'ERROR', intentos: 3 });
      expect(db.agenteFlujo.filas[0].estatus).toBe('ERROR');
      expect(db.agenteBitacora.filas).toEqual([expect.objectContaining({ origen: 'REGLAS', explicacion: 'La solicitud ya no está pendiente' })]);
      expect(db.solicitudCompra.filas).toEqual([]);

      await motor.procesarPendientes();
      expect(almacenista.reunir).toHaveBeenCalledTimes(3);
    });

    it('al terminar bien borra el error del intento anterior', async () => {
      const { db, motor, almacenista } = conTarea();
      almacenista.reunir.mockRejectedValueOnce(new Error('falló'));
      await motor.procesarPendientes();
      await motor.procesarPendientes();
      expect(db.agenteTarea.filas[0]).toMatchObject({ estatus: 'TERMINADA', intentos: 2, error: null });
    });

    it.each([
      ['de Prisma', new Prisma.PrismaClientKnownRequestError('Invalid `tx.x.create()` in C:/src', { code: 'P2002', clientVersion: '5' }), /P2002/],
      ['con la conexión', new Error("no llega a postgresql://erp:secreto@db:5432/erp"), /registro del servidor/],
      ['con la conexión en mayúsculas', new Error('POSTGRESQL://erp:secreto@db'), /registro del servidor/],
      ['con host y password', new Error('falló: host=db user=erp password=secreto'), /registro del servidor/],
      ['con Password suelto', new Error('falló: Password = secreto'), /registro del servidor/],
      ['con SQL', new Error('falló SELECT secreto FROM usuarios'), /registro del servidor/],
      ['con SQL en minúsculas', new Error('falló select secreto from usuarios'), /registro del servidor/],
    ])('un error %s no se cuenta en la tarea, sólo en el registro', async (_caso, error, esperado) => {
      const { db, motor, almacenista } = conTarea();
      almacenista.reunir.mockRejectedValue(error);
      await motor.procesarPendientes();
      expect(db.agenteTarea.filas[0].error).toMatch(esperado);
      expect(db.agenteTarea.filas[0].error).not.toMatch(/secreto|Invalid|SELECT/i);
      expect(errores.mock.calls.flat().join(' ')).toContain(error.message);
    });

    it('recorta el error a 500 caracteres', async () => {
      const { db, motor, almacenista } = conTarea();
      almacenista.reunir.mockRejectedValue(new Error('y'.repeat(900)));
      await motor.procesarPendientes();
      expect(db.agenteTarea.filas[0].error).toHaveLength(500);
    });

    it('una tarea en proceso desde hace 11 minutos vuelve a la cola; una de 9, no', async () => {
      const { db, motor } = conTarea({ estatus: 'EN_PROCESO', intentos: 1, tomadaAt: haceMinutos(11) }, {
        agenteDepartamento: [nodo('ALMACEN', 90, { activo: false })],
      });
      db.agenteTarea.filas.push({ id: 2, flujoId: 2, departamento: 'ALMACEN', estatus: 'EN_PROCESO', intentos: 1, tomadaAt: haceMinutos(9) });
      await motor.procesarPendientes();
      expect(db.agenteTarea.filas.map((t: any) => t.estatus)).toEqual(['PENDIENTE', 'EN_PROCESO']);
      expect(db.agenteTarea.filas[0]).toMatchObject({ intentos: 1, tomadaAt: null });
    });

    it('si el servidor se cae tres veces a media tarea, queda en ERROR', async () => {
      const { db, motor, almacenista } = conTarea({ estatus: 'EN_PROCESO', intentos: 3, tomadaAt: haceMinutos(11) });
      await motor.procesarPendientes();
      expect(almacenista.reunir).not.toHaveBeenCalled();
      expect(db.agenteTarea.filas[0].estatus).toBe('ERROR');
      expect(db.agenteFlujo.filas[0].estatus).toBe('ERROR');
      expect(db.agenteBitacora.filas).toHaveLength(1);
    });

    describe('si otro proceso tomó la tarea mientras tanto', () => {
      const deOtro = new Date(Date.now() + 5);
      const quitar = (db: any) => Object.assign(db.agenteTarea.filas[0], { tomadaAt: deOtro, intentos: 2 });
      const intacta = (db: any) => {
        expect(db.agenteTarea.filas).toEqual([expect.objectContaining({ estatus: 'EN_PROCESO', tomadaAt: deOtro, intentos: 2 })]);
        expect(db.agenteTarea.filas[0].error).toBeFalsy();
        expect(db.agenteFlujo.filas[0].estatus).toBe('EN_CURSO');
        expect(db.agenteBitacora.filas).toEqual([]);
        expect(db.solicitudCompra.filas).toEqual([]);
      };

      it('no guarda nada al terminar', async () => {
        const { db, motor, almacenista } = conTarea();
        almacenista.decidir.mockImplementation(async () => { quitar(db); return { datos: {}, explicacion: '', origen: 'REGLAS' }; });
        almacenista.aplicar.mockImplementation(async (tx: any) => {
          await tx.solicitudCompra.create({ data: { folio: 'SOL-1' } });
          return { resumen: 'x', salida: {} };
        });
        expect(await motor.procesarPendientes()).toBe(0);
        expect(almacenista.aplicar).toHaveBeenCalled();
        intacta(db);
      });

      it('su error no se le cuenta al nuevo dueño', async () => {
        const { db, motor, almacenista } = conTarea({ intentos: 2 });
        almacenista.decidir.mockImplementation(async () => { quitar(db); throw new Error('falló'); });
        await motor.procesarPendientes();
        intacta(db);
      });

      it('una pausa tampoco le quita el intento', async () => {
        const { db, motor, almacenista } = conTarea();
        almacenista.decidir.mockImplementation(async () => {
          quitar(db);
          db.agenteDepartamento.filas[0].activo = false;
          return { datos: {}, explicacion: '', origen: 'REGLAS' };
        });
        await motor.procesarPendientes();
        intacta(db);
      });
    });

    it('no se encima consigo mismo, y suelta el candado aunque falle', async () => {
      const { db, motor, almacenista } = conTarea();
      db.agenteTarea.findMany.mockRejectedValueOnce(new Error('sin base'));
      await expect(motor.procesarPendientes()).rejects.toThrow('sin base');

      const primera = motor.procesarPendientes();
      expect(await motor.procesarPendientes()).toBe(0);
      expect(await primera).toBe(3);
      expect(almacenista.reunir).toHaveBeenCalledTimes(1);
    });

    it('el intervalo registra una falla de la base una sola vez, hasta que se recupera', async () => {
      const { db, motor, almacenista } = conTarea();
      const leer = db.agenteTarea.findMany.getMockImplementation();
      db.agenteTarea.findMany.mockRejectedValue(new Error('no existe la tabla agentes_tareas'));
      for (let i = 0; i < 4; i++) await motor.revisarCola();
      expect(errores).toHaveBeenCalledTimes(1);
      expect(errores.mock.calls[0][0]).toContain('no existe la tabla');

      const avisos = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      db.agenteTarea.findMany.mockImplementation(leer);
      await motor.revisarCola();
      await motor.revisarCola();
      expect(almacenista.reunir).toHaveBeenCalledTimes(1);
      expect(avisos).toHaveBeenCalledTimes(1);

      db.agenteTarea.findMany.mockRejectedValue(new Error('se cayó otra vez'));
      await motor.revisarCola();
      expect(errores).toHaveBeenCalledTimes(2);
    });

    it('una vuelta que se encima con otra que está fallando no cuenta como recuperada', async () => {
      const { db, motor } = conTarea();
      db.agenteTarea.findMany.mockRejectedValue(new Error('sin base'));
      await Promise.all([motor.revisarCola(), motor.revisarCola()]);
      await Promise.all([motor.revisarCola(), motor.revisarCola()]);
      expect(errores).toHaveBeenCalledTimes(1);
    });

    it('no hace nada en modo TIENDA', async () => {
      const { db, motor } = conTarea();
      process.env.ERP_MODO = 'TIENDA';
      expect(await motor.procesarPendientes()).toBe(0);
      expect(db.agenteTarea.findMany).not.toHaveBeenCalled();
    });
  });

  describe('reintentar', () => {
    const enError = (otros: any = {}) =>
      conTarea({ estatus: 'ERROR', intentos: 3, error: 'falló' }, { agenteFlujo: [{ id: 1, sucursalId: 2, almacenId: 5, estatus: 'ERROR' }], ...otros });

    it('regresa la tarea a la cola y el flujo a EN_CURSO', async () => {
      const { db, motor } = enError();
      await motor.reintentar(1);
      expect(db.agenteTarea.filas[0]).toMatchObject({ estatus: 'PENDIENTE', intentos: 0, error: null });
      expect(db.agenteFlujo.filas[0].estatus).toBe('EN_CURSO');
      expect(db.$executeRaw.mock.calls[0][0].join('?')).toContain('pg_advisory_xact_lock(7017, ?');
    });

    it.each(['PENDIENTE', 'EN_PROCESO', 'TERMINADA'])('rechaza una tarea %s', async (estatus) => {
      const { db, motor } = conTarea({ estatus, intentos: 1 });
      await expect(motor.reintentar(1)).rejects.toThrow(BadRequestException);
      expect(db.agenteTarea.filas[0]).toMatchObject({ estatus, intentos: 1 });
    });

    it('rechaza una tarea que no existe', async () => {
      await expect(montar().motor.reintentar(99)).rejects.toThrow(NotFoundException);
    });

    it('no deja dos flujos en curso en el mismo almacén', async () => {
      const { db, motor } = enError();
      await motor.iniciar({ almacenId: 5, iniciadoPorId: 3 });
      await expect(motor.reintentar(1)).rejects.toThrow(/en curso/);
      expect(db.agenteTarea.filas[0].estatus).toBe('ERROR');
    });

    // Volver a pedir lo que el flujo nuevo ya pidió duplicaría las órdenes
    it.each(['ALMACEN', 'COMPRAS'])('rechaza la de %s si el almacén ya tuvo un flujo posterior', async (departamento) => {
      const { db, motor } = conTarea({ estatus: 'ERROR', intentos: 3, error: 'falló', departamento }, {
        agenteFlujo: [{ id: 1, almacenId: 5, estatus: 'ERROR' }, { id: 2, almacenId: 5, estatus: 'ESPERANDO_AUTORIZACION' }],
      });
      await expect(motor.reintentar(1)).rejects.toThrow(/Revisar ahora/);
      expect(db.agenteTarea.filas[0]).toMatchObject({ estatus: 'ERROR', intentos: 3, error: 'falló' });
      expect(db.agenteFlujo.filas[0].estatus).toBe('ERROR');
    });

    it.each([
      ['la de Finanzas con un flujo posterior terminado', 'FINANZAS', 5],
      ['la de Compras si el posterior es de otro almacén', 'COMPRAS', 6],
    ])('acepta %s', async (_caso, departamento, otroAlmacen) => {
      const { db, motor } = conTarea({ estatus: 'ERROR', intentos: 3, departamento }, {
        almacen: [almacen(5)],
        agenteFlujo: [{ id: 1, almacenId: 5, estatus: 'ERROR' }, { id: 2, almacenId: otroAlmacen, estatus: 'ESPERANDO_AUTORIZACION' }],
      });
      await motor.reintentar(1);
      expect(db.agenteTarea.filas[0].estatus).toBe('PENDIENTE');
      expect(db.agenteFlujo.filas[0].estatus).toBe('EN_CURSO');
    });

    it('no corre en modo TIENDA', async () => {
      const { db, motor } = enError();
      process.env.ERP_MODO = 'TIENDA';
      await expect(motor.reintentar(1)).rejects.toThrow(BadRequestException);
      expect(db.agenteTarea.filas[0].estatus).toBe('ERROR');
    });

    it('rechaza si la sucursal ya tiene servidor propio', async () => {
      const { motor } = enError({ sucursalSync: [{ sucursalId: 2, activo: true }] });
      await expect(motor.reintentar(1)).rejects.toThrow(BadRequestException);
    });
  });

  describe('horario', () => {
    it('inicia un flujo por almacén; si uno falla, siguen los demás', async () => {
      const { db, motor } = montar({ almacen: [almacen(5), almacen(6), almacen(7)] });
      db.$executeRaw.mockRejectedValueOnce(new Error('candado'));
      await motor.iniciarDelDia();
      expect(db.agenteFlujo.filas.map((f: any) => [f.almacenId, f.iniciadoPorId])).toEqual([[6, null], [7, null]]);
      expect(errores.mock.calls.flat().join(' ')).toMatch(/almacén 5.*candado/);
    });

    it('no inicia nada con Almacén en pausa ni en modo TIENDA', async () => {
      const pausado = montar({ agenteDepartamento: [nodo('ALMACEN', 90, { activo: false })] });
      await pausado.motor.iniciarDelDia();
      expect(pausado.db.agenteFlujo.filas).toEqual([]);

      const tienda = montar();
      process.env.ERP_MODO = 'TIENDA';
      await tienda.motor.iniciarDelDia();
      expect(tienda.db.agenteFlujo.filas).toEqual([]);
    });

    /** Con el @nestjs/schedule real; `cerrar` quita el intervalo y el horario. */
    async function arrancar() {
      const { db } = montar();
      const modulo = await Test.createTestingModule({
        imports: [ScheduleModule.forRoot()],
        providers: [
          MotorService,
          { provide: PrismaService, useValue: db },
          ...[AgenteAlmacen, AgenteCompras, AgenteFinanzas].map((a) => ({ provide: a, useValue: {} })),
        ],
      }).compile();
      await modulo.init();
      return { modulo, motor: modulo.get(MotorService), registro: modulo.get(SchedulerRegistry) };
    }

    // La zona se fija después de importar el motor, como pasa con la de backend/.env
    it.each([['America/Tijuana', 'America/Tijuana'], [undefined, 'America/Chihuahua']])(
      'con TZ_NEGOCIO=%s corre a las 6:00 de %s', async (zona, esperada) => {
        if (zona) process.env.TZ_NEGOCIO = zona;
        else delete process.env.TZ_NEGOCIO;
        const { modulo, motor, registro } = await arrancar();
        try {
          const [trabajo] = [...registro.getCronJobs().values()];
          const proxima = trabajo.nextDate();
          expect([proxima.zoneName, proxima.hour, proxima.minute]).toEqual([esperada, 6, 0]);
          expect(registro.getIntervals()).toHaveLength(1);

          const correr = jest.spyOn(motor, 'iniciarDelDia').mockRejectedValue(new Error('sin base'));
          await trabajo.fireOnTick();
          expect(correr).toHaveBeenCalledTimes(1);
          expect(errores.mock.calls.flat().join(' ')).toContain('sin base');
        } finally {
          await modulo.close();
        }
        expect(registro.getCronJobs().size + registro.getIntervals().length).toBe(0);
      });

    it('en modo TIENDA no registra el horario', async () => {
      process.env.ERP_MODO = 'TIENDA';
      const { modulo, registro } = await arrancar();
      expect(registro.getCronJobs().size).toBe(0);
      await modulo.close();
    });
  });
});
