import { ArgumentMetadata, BadRequestException, ForbiddenException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { ScheduleModule, SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { baseFalsa } from '../../test/base-falsa';
import { CommonModule } from '../common/common.module';
import { AUDIT_KEY } from '../common/decorators/audit.decorator';
import { PERMISSIONS_KEY } from '../common/decorators/permissions.decorator';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { AgentesController } from './agentes.controller';
import { ActivoDto, ParametrosDto, RevisarDto } from './agentes.dto';
import { AgentesModule } from './agentes.module';
import { AgentesService } from './agentes.service';
import { MotorService } from './motor.service';

const dec = (n: number) => new Prisma.Decimal(n);
const almacen = (id: number, sucursalId: number, extra: any = {}) => ({
  id, sucursalId, nombre: `Bodega ${id}`, activo: true, tipo: 'PRINCIPAL', sucursal: { activo: true, nombre: `Sucursal ${sucursalId}` }, ...extra,
});
const nodo = (clave: string, extra: any = {}) => ({
  clave, nombre: clave, tieneAgente: !['VENTAS', 'DIRECCION'].includes(clave), activo: false, usuarioId: null, parametros: {}, ...extra,
});
const flujo = (id: number, sucursalId: number, almacenId: number, extra: any = {}) => ({
  id, sucursalId, almacenId, estatus: 'ERROR', solicitudId: null, tareas: [], ...extra,
});
const tarea = (id: number, f: any, departamento: string, estatus: string, extra: any = {}) => ({
  id, flujoId: f.id, flujo: f, departamento, estatus, intentos: 0, error: null, salida: null, ...extra,
});
const paso = (id: number, f: any, departamento: string, extra: any = {}) => ({
  id, flujoId: f.id, flujo: f, departamento, accion: `Acción ${id}`, explicacion: `Porque ${id}`, origen: 'REGLAS', createdAt: new Date(id * 1000), ...extra,
});
const orden = (id: number, sucursalId: number, extra: any = {}) => ({
  id, folio: `OC-${id}`, sucursalId, estatus: 'PENDIENTE_APROBACION', creadoPorUsr: { username: 'agente-compras' }, solicitudId: 100 + id,
  total: dec(116), proveedor: { razonSocial: 'La Central' }, almacenDestino: { nombre: 'Bodega 1' },
  detalles: [{ id: 1, productoId: 9, cantidadOrdenada: dec(10), costoUnitario: dec(10), total: dec(116), producto: { descripcionCorta: 'Arroz' } }],
  ...extra,
});

/** Sucursal 1 es del tenant 7; la 2 no. */
function montar(datos: Parameters<typeof baseFalsa>[0] = {}) {
  const f1 = flujo(1, 1, 1);
  const f2 = flujo(2, 2, 2);
  const db: any = baseFalsa({
    tenantSucursal: [{ tenantId: 7, sucursalId: 1 }],
    almacen: [almacen(1, 1), almacen(2, 2)],
    agenteDepartamento: ['DIRECCION', 'FINANZAS', 'COMPRAS', 'ALMACEN', 'VENTAS'].map((c) => nodo(c)),
    agenteConexion: [{ id: 1, origen: 'ALMACEN', destino: 'COMPRAS', activa: true }],
    agenteFlujo: [f1, f2],
    agenteTarea: [tarea(1, f1, 'ALMACEN', 'ERROR'), tarea(2, f2, 'ALMACEN', 'ERROR')],
    agenteBitacora: [paso(1, f1, 'ALMACEN'), paso(2, f2, 'ALMACEN')],
    ordenCompra: [orden(1, 1), orden(2, 2)],
    ...datos,
  });
  const motor = new MotorService(db, new SchedulerRegistry(), {} as any, {} as any, {} as any);
  const service = new AgentesService(db, new TenantScopeService(db), motor);
  return { db, motor, service };
}

const deNodo = async (service: AgentesService, clave: string, tenantId: number | null = null) =>
  (await service.mapa(tenantId)).nodos.find((n) => n.clave === clave);

describe('AgentesService (ADR-017)', () => {
  const entorno = { ...process.env };
  beforeEach(() => {
    delete process.env.ERP_MODO;
    delete process.env.AGENTES_IA;
  });
  afterEach(() => {
    process.env = { ...entorno };
  });

  describe('mapa', () => {
    it('devuelve los nodos en orden, las conexiones, los almacenes y lo por autorizar', async () => {
      const { service } = montar();
      const mapa = await service.mapa(null);
      expect(mapa).toMatchObject({ ia: 'no', disponible: true, porAutorizar: 2 });
      expect(mapa.nodos.map((n) => n.clave)).toEqual(['VENTAS', 'ALMACEN', 'COMPRAS', 'FINANZAS', 'DIRECCION']);
      expect(mapa.conexiones).toMatchObject([{ origen: 'ALMACEN', destino: 'COMPRAS', activa: true }]);
      expect(mapa.almacenes).toEqual([
        { id: 1, nombre: 'Bodega 1', sucursal: 'Sucursal 1' },
        { id: 2, nombre: 'Bodega 2', sucursal: 'Sucursal 2' },
      ]);
      expect(mapa.nodos[1]).toEqual({
        clave: 'ALMACEN', nombre: 'ALMACEN', tieneAgente: true, activo: false, parametros: {},
        pendientes: 0, trabajando: false, errores: 2,
        ultimaAccion: { accion: 'Acción 2', explicacion: 'Porque 2', origen: 'REGLAS', createdAt: new Date(2000) },
      });
      expect(mapa.nodos[4]).toMatchObject({ clave: 'DIRECCION', pendientes: 2, errores: 0, ultimaAccion: null });
    });

    it('con tenant sólo cuenta y muestra lo de sus sucursales', async () => {
      const { service } = montar();
      const mapa = await service.mapa(7);
      expect(mapa.porAutorizar).toBe(1);
      expect(mapa.almacenes.map((a) => a.id)).toEqual([1]);
      expect(mapa.nodos[1]).toMatchObject({ errores: 1, ultimaAccion: { accion: 'Acción 1' } });
    });

    it('cuenta pendientes, trabajando y sólo los errores del último flujo de cada almacén', async () => {
      const viejo = flujo(1, 1, 1);
      const nuevo = flujo(3, 1, 1, { estatus: 'EN_CURSO' });
      const { service } = montar({
        agenteFlujo: [viejo, nuevo],
        agenteTarea: [
          tarea(1, viejo, 'ALMACEN', 'ERROR'),
          tarea(2, nuevo, 'ALMACEN', 'PENDIENTE'),
          tarea(3, nuevo, 'COMPRAS', 'EN_PROCESO'),
          tarea(4, nuevo, 'FINANZAS', 'ERROR'),
        ],
      });
      expect(await deNodo(service, 'ALMACEN')).toMatchObject({ pendientes: 1, trabajando: false, errores: 0 });
      expect(await deNodo(service, 'COMPRAS')).toMatchObject({ pendientes: 0, trabajando: true, errores: 0 });
      expect(await deNodo(service, 'FINANZAS')).toMatchObject({ errores: 1 });
    });

    it('los errores de un almacén que ya no participa no cuentan', async () => {
      const { service } = montar({ almacen: [almacen(1, 1, { activo: false }), almacen(2, 2)] });
      expect(await deNodo(service, 'ALMACEN')).toMatchObject({ errores: 1 });
    });

    describe('errores de Finanzas de flujos anteriores', () => {
      const viejo = flujo(1, 1, 1);
      const nuevo = flujo(3, 1, 1, { estatus: 'SIN_NOVEDAD' });
      const conOrden = (estatus: string, extra: any = {}) => montar({
        agenteFlujo: [viejo, nuevo],
        agenteTarea: [tarea(1, viejo, 'FINANZAS', 'ERROR', { entrada: { ordenIds: [8, 9] } })],
        ordenCompra: [orden(8, 1, { estatus: 'CANCELADA' }), orden(9, 1, { estatus })],
        ...extra,
      });

      it('cuentan mientras alguna de sus órdenes siga en borrador', async () => {
        expect(await deNodo(conOrden('BORRADOR').service, 'FINANZAS')).toMatchObject({ errores: 1 });
        expect(await deNodo(conOrden('PENDIENTE_APROBACION').service, 'FINANZAS')).toMatchObject({ errores: 0 });
      });

      it('también si el almacén ya no participa, y respetan el tenant', async () => {
        const { service } = conOrden('BORRADOR', { almacen: [almacen(1, 1, { activo: false })], tenantSucursal: [{ tenantId: 7, sucursalId: 2 }] });
        expect(await deNodo(service, 'FINANZAS')).toMatchObject({ errores: 1 });
        expect(await deNodo(service, 'FINANZAS', 7)).toMatchObject({ errores: 0 });
      });

      it('el detalle la trae para reintentar aunque haya más de 50 tareas después', async () => {
        const otras = Array.from({ length: 60 }, (_, i) => tarea(i + 10, nuevo, 'FINANZAS', 'TERMINADA'));
        const { service } = conOrden('BORRADOR', {
          agenteTarea: [tarea(1, viejo, 'FINANZAS', 'ERROR', { entrada: { ordenIds: [9] } }), ...otras],
        });
        const { tareas } = await service.detalle('FINANZAS', null);
        expect(tareas).toHaveLength(51);
        expect(tareas[50]).toMatchObject({ id: 1, puedeReintentar: true });
      });
    });

    it('en modo TIENDA no está disponible y no falla', async () => {
      const { service } = montar();
      process.env.ERP_MODO = 'TIENDA';
      process.env.AGENTES_IA = 'ollama';
      expect(await service.mapa(null)).toEqual({ ia: 'ollama', disponible: false, nodos: [], conexiones: [], almacenes: [], porAutorizar: 0 });
    });
  });

  describe('detalle', () => {
    it('con tenant sólo trae lo de sus sucursales', async () => {
      const { service } = montar();
      const { tareas, bitacora } = await service.detalle('ALMACEN', 7);
      expect(tareas.map((t) => t.id)).toEqual([1]);
      expect(tareas[0]).toMatchObject({ flujoId: 1, almacen: 'Bodega 1', estatus: 'ERROR', puedeReintentar: true });
      expect(bitacora.map((b) => b.id)).toEqual([1]);
    });

    it('trae las últimas 50 de cada una, de la más nueva a la más vieja', async () => {
      const f = flujo(1, 1, 1);
      const ids = Array.from({ length: 60 }, (_, i) => i + 1);
      const { service } = montar({
        agenteFlujo: [f],
        agenteTarea: ids.map((i) => tarea(i, f, 'ALMACEN', 'TERMINADA')),
        agenteBitacora: ids.map((i) => paso(i, f, 'ALMACEN')),
      });
      const { tareas, bitacora } = await service.detalle('ALMACEN', null);
      for (const lista of [tareas, bitacora]) {
        expect(lista).toHaveLength(50);
        expect(lista[0].id).toBe(60);
      }
    });

    it.each([
      ['un flujo posterior', 'ALMACEN', [flujo(3, 1, 1, { estatus: 'SIN_NOVEDAD' })], false],
      ['un flujo posterior, si es de Finanzas', 'FINANZAS', [flujo(3, 1, 1, { estatus: 'SIN_NOVEDAD' })], true],
      ['otro flujo en curso, aunque sea de Finanzas', 'FINANZAS', [flujo(3, 1, 1, { estatus: 'EN_CURSO' })], false],
      ['sólo flujos de otro almacén', 'ALMACEN', [flujo(3, 2, 2, { estatus: 'EN_CURSO' })], true],
    ])('puedeReintentar coincide con el motor con %s', async (_caso, departamento, otros: any[], puede) => {
      const f = flujo(1, 1, 1);
      const { service, motor } = montar({ agenteFlujo: [f, ...otros], agenteTarea: [tarea(1, f, departamento as string, 'ERROR')] });
      const { tareas } = await service.detalle(departamento as string, null);
      expect(tareas[0].puedeReintentar).toBe(puede);
      const intento = motor.reintentar(1);
      await (puede ? expect(intento).resolves.toBeUndefined() : expect(intento).rejects.toThrow(BadRequestException));
    });

    it('una tarea terminada, o de un almacén que ya no participa, no se puede reintentar', async () => {
      const f = flujo(1, 1, 1);
      const { service } = montar({
        almacen: [almacen(1, 1, { activo: false })], agenteFlujo: [f], agenteTarea: [tarea(1, f, 'ALMACEN', 'ERROR')],
      });
      expect((await service.detalle('ALMACEN', null)).tareas[0].puedeReintentar).toBe(false);
      const otra = montar({ agenteFlujo: [f], agenteTarea: [tarea(1, f, 'ALMACEN', 'TERMINADA')] });
      expect((await otra.service.detalle('ALMACEN', null)).tareas[0].puedeReintentar).toBe(false);
    });

    it.each(['VENTAS', 'DIRECCION'])('%s no tiene tareas ni bitácora', async (clave) => {
      expect(await montar().service.detalle(clave, null)).toEqual({ tareas: [], bitacora: [] });
    });

    it('un departamento que no existe da NotFoundException', async () => {
      await expect(montar().service.detalle('NOMINA', null)).rejects.toThrow(NotFoundException);
    });
  });

  describe('por autorizar', () => {
    const dictamen = { ordenId: 1, folio: 'OC-1', total: 116, disponible: 500, queda: 384, dictamen: 'FAVORABLE', explicacion: 'Alcanza' };
    const conSalidas = flujo(1, 1, 1, {
      solicitudId: 101,
      tareas: [
        { departamento: 'COMPRAS', salida: { ordenIds: [1], sinProveedor: [{ productoId: 9, descripcion: 'Sal' }], sinCosto: [] } },
        { departamento: 'FINANZAS', salida: { dictamenes: [dictamen] }, terminadaAt: new Date(5000) },
      ],
    });

    it('trae sólo las órdenes del agente pendientes de aprobar, con su dictamen y números de JS', async () => {
      const { service, db } = montar({
        agenteFlujo: [conSalidas],
        ordenCompra: [
          orden(1, 1),
          orden(3, 1, { estatus: 'BORRADOR' }),
          orden(4, 1, { estatus: 'APROBADA' }),
          orden(5, 1, { creadoPorUsr: { username: 'admin' } }),
        ],
      });
      expect(await service.porAutorizar(null)).toEqual([{
        ordenId: 1, folio: 'OC-1', proveedor: 'La Central', almacen: 'Bodega 1', total: 116,
        dictamen: 'FAVORABLE', explicacion: 'Alcanza', disponible: 500, queda: 384, revisadaAt: new Date(5000),
        renglones: [{ descripcion: 'Arroz', cantidad: 10, costoUnitario: 10, total: 116 }],
        sinProveedor: [{ productoId: 9, descripcion: 'Sal' }], sinCosto: [], masBaratos: [],
      }]);
      expect(db.ordenCompra.findMany).toHaveBeenCalledTimes(1);
      expect(db.agenteFlujo.findMany).toHaveBeenCalledTimes(1);
    });

    it('cada orden trae sólo los avisos de más barato de sus renglones', async () => {
      const aviso = (productoId: number) => ({ productoId, descripcion: `P${productoId}`, proveedor: 'Otro', costo: 9, costoElegido: 10 });
      const renglones = (productoId: number) => ({ detalles: [{ ...orden(1, 1).detalles[0], productoId }] });
      const { service } = montar({
        agenteFlujo: [flujo(1, 1, 1, {
          solicitudId: 101,
          tareas: [{ departamento: 'COMPRAS', salida: { ordenIds: [1, 3], masBaratos: [aviso(9), aviso(8), aviso(7)] } }],
        })],
        ordenCompra: [orden(1, 1, renglones(9)), orden(3, 1, { solicitudId: 101, ...renglones(8) })],
      });
      expect((await service.porAutorizar(null)).map((o) => o.masBaratos)).toEqual([[aviso(9)], [aviso(8)]]);
    });

    it('sin dictamen la orden se muestra igual', async () => {
      const { service } = montar({ agenteFlujo: [], ordenCompra: [orden(1, 1)] });
      expect(await service.porAutorizar(null)).toEqual([
        expect.objectContaining({ ordenId: 1, dictamen: null, explicacion: null, disponible: null, queda: null, revisadaAt: null, sinProveedor: [], sinCosto: [], masBaratos: [] }),
      ]);
    });

    it('con tenant sólo trae las de sus sucursales', async () => {
      expect((await montar().service.porAutorizar(7)).map((o) => o.ordenId)).toEqual([1]);
    });
  });

  describe('revisar y reintentar', () => {
    it('con tenant, fuera de sus sucursales dan NotFoundException y no tocan nada', async () => {
      const { service, motor } = montar();
      const iniciar = jest.spyOn(motor, 'iniciar');
      const reintentar = jest.spyOn(motor, 'reintentar');
      await expect(service.revisar(2, 3, 7)).rejects.toThrow(NotFoundException);
      await expect(service.revisar(99, 3, 7)).rejects.toThrow(NotFoundException);
      await expect(service.reintentar(2, 7)).rejects.toThrow(NotFoundException);
      await expect(service.reintentar(99, 7)).rejects.toThrow(NotFoundException);
      expect(iniciar).not.toHaveBeenCalled();
      expect(reintentar).not.toHaveBeenCalled();
    });

    it('dentro de su alcance pasan al motor', async () => {
      const { service, motor } = montar();
      const iniciar = jest.spyOn(motor, 'iniciar').mockResolvedValue({ flujoId: 9, nuevo: true, departamento: 'ALMACEN' });
      const reintentar = jest.spyOn(motor, 'reintentar').mockResolvedValue();
      expect(await service.revisar(1, 3, 7)).toEqual({ flujoId: 9, nuevo: true, departamento: 'ALMACEN' });
      expect(iniciar).toHaveBeenCalledWith({ almacenId: 1, iniciadoPorId: 3 });
      expect(await service.reintentar(1, 7)).toEqual({ ok: true });
      expect(reintentar).toHaveBeenCalledWith(1);
    });
  });

  describe('encender, pausar y parámetros', () => {
    it('con tenant dan ForbiddenException', async () => {
      const { service, db } = montar();
      await expect(service.estado('ALMACEN', true, 7)).rejects.toThrow(ForbiddenException);
      await expect(service.pausarTodos(7)).rejects.toThrow(ForbiddenException);
      await expect(service.parametros('ALMACEN', { diasEspera: 3 }, 7)).rejects.toThrow(ForbiddenException);
      expect(db.agenteDepartamento.updateMany).not.toHaveBeenCalled();
    });

    it('enciende y apaga un agente y devuelve el nodo', async () => {
      const { service } = montar();
      expect(await service.estado('ALMACEN', true, null)).toMatchObject({ clave: 'ALMACEN', activo: true, errores: 2 });
      expect(await service.estado('ALMACEN', false, null)).toMatchObject({ activo: false });
    });

    it.each(['VENTAS', 'DIRECCION'])('no se puede encender %s', async (clave) => {
      await expect(montar().service.estado(clave, true, null)).rejects.toThrow(BadRequestException);
    });

    it('en modo TIENDA no se enciende', async () => {
      const { service, db } = montar();
      process.env.ERP_MODO = 'TIENDA';
      await expect(service.estado('ALMACEN', true, null)).rejects.toThrow(BadRequestException);
      expect(db.agenteDepartamento.filas.every((n: any) => !n.activo)).toBe(true);
    });

    it('un departamento que no existe da NotFoundException', async () => {
      const { service } = montar();
      await expect(service.estado('NOMINA', true, null)).rejects.toThrow(NotFoundException);
      await expect(service.parametros('NOMINA', {}, null)).rejects.toThrow(NotFoundException);
    });

    it('pausar todos dice cuántos estaban activos', async () => {
      const { service, db } = montar({ agenteDepartamento: [nodo('ALMACEN', { activo: true }), nodo('COMPRAS', { activo: true }), nodo('FINANZAS')] });
      expect(await service.pausarTodos(null)).toEqual({ pausados: 2 });
      expect(db.agenteDepartamento.filas.every((n: any) => !n.activo)).toBe(true);
    });

    it('junta las claves recibidas con los parámetros que ya había', async () => {
      const { service } = montar({ agenteDepartamento: [nodo('ALMACEN', { parametros: { diasEspera: 7, maximoProductos: 50 } })] });
      expect(await service.parametros('ALMACEN', { maximoProductos: 1 }, null)).toMatchObject({ parametros: { diasEspera: 7, maximoProductos: 1 } });
    });

    it.each([
      ['ALMACEN', { diasEspera: 0, maximoProductos: 50 }],
      ['ALMACEN', { diasEspera: 365 }],
      ['FINANZAS', { reservaMinima: 1500.5, diasVencimiento: 365 }],
      ['COMPRAS', {}],
    ])('%s acepta %j', async (clave, parametros) => {
      await expect(montar().service.parametros(clave, parametros, null)).resolves.toMatchObject({ parametros });
    });

    it.each([
      ['ALMACEN', { reservaMinima: 1 }],
      ['ALMACEN', { constructor: 1 }],
      ['ALMACEN', { diasEspera: -1 }],
      ['ALMACEN', { diasEspera: 1.5 }],
      ['ALMACEN', { diasEspera: 366 }],
      ['FINANZAS', { diasVencimiento: 366 }],
      ['ALMACEN', { diasEspera: '3' }],
      ['ALMACEN', { diasEspera: null }],
      ['ALMACEN', { maximoProductos: 0 }],
      ['ALMACEN', { maximoProductos: 51 }],
      ['ALMACEN', { maximoProductos: 2.5 }],
      ['FINANZAS', { reservaMinima: -0.01 }],
      ['FINANZAS', { reservaMinima: Infinity }],
      ['FINANZAS', { diasVencimiento: NaN }],
      ['FINANZAS', { diasVencimiento: 1.5 }],
      ['COMPRAS', { diasEspera: 1 }],
      ['VENTAS', { diasEspera: 1 }],
    ])('%s rechaza %j', async (clave, parametros) => {
      const { service, db } = montar();
      await expect(service.parametros(clave, parametros, null)).rejects.toThrow(BadRequestException);
      expect(db.agenteDepartamento.updateMany).not.toHaveBeenCalled();
    });
  });
});

describe('DTO de los agentes, con el ValidationPipe de main.ts (ADR-017)', () => {
  const pipe = new ValidationPipe({
    whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: true },
  });
  const validar = (metatype: ArgumentMetadata['metatype'], body: unknown) => pipe.transform(body, { type: 'body', metatype });

  it('deja pasar el objeto libre de parámetros sin cambiar sus valores', async () => {
    const dto = await validar(ParametrosDto, { parametros: { maximoProductos: 10, loQueSea: '3' } });
    expect(dto.parametros).toEqual({ maximoProductos: 10, loQueSea: '3' });
  });

  it.each([{}, { parametros: 5 }, { parametros: [1] }, { parametros: null }, { parametros: {}, otra: 1 }])(
    'rechaza %j como parámetros',
    async (body) => {
      await expect(validar(ParametrosDto, body)).rejects.toThrow(BadRequestException);
    },
  );

  it('activo sólo admite un booleano: el texto "false" no enciende', async () => {
    expect(await validar(ActivoDto, { activo: false })).toEqual({ activo: false });
    for (const activo of ['false', 'true', 0, 1, null]) {
      await expect(validar(ActivoDto, { activo })).rejects.toThrow(BadRequestException);
    }
  });

  it('almacenId es un entero positivo', async () => {
    expect(await validar(RevisarDto, { almacenId: 2 })).toEqual({ almacenId: 2 });
    for (const body of [{}, { almacenId: 'x' }, { almacenId: 1.5 }, { almacenId: 0 }]) {
      await expect(validar(RevisarDto, body)).rejects.toThrow(BadRequestException);
    }
  });
});

describe('AgentesModule (ADR-017)', () => {
  it('Nest arma sus dependencias, con el motor registrado', async () => {
    const modulo = await Test.createTestingModule({ imports: [ScheduleModule.forRoot(), PrismaModule, CommonModule, AgentesModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();
    expect(modulo.get(AgentesController)).toBeInstanceOf(AgentesController);
    expect(modulo.get(MotorService)).toBeInstanceOf(MotorService);
    await modulo.close();
  });

  it.each([
    ['mapa', 'agentes.read', undefined],
    ['detalle', 'agentes.read', undefined],
    ['porAutorizar', 'agentes.read', undefined],
    ['revisar', 'agentes.update', 'REVISAR'],
    ['estado', 'agentes.update', 'ESTADO'],
    ['pausarTodos', 'agentes.update', 'PAUSAR_TODOS'],
    ['parametros', 'agentes.update', 'PARAMETROS'],
    ['reintentar', 'agentes.update', 'REINTENTAR'],
  ])('%s pide %s y audita los cambios', (metodo, permiso, accion) => {
    const manejador = AgentesController.prototype[metodo];
    expect(Reflect.getMetadata(PERMISSIONS_KEY, manejador)).toEqual([permiso]);
    expect(Reflect.getMetadata(AUDIT_KEY, manejador)?.accion).toBe(accion);
  });
});
