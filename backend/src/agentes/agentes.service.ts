import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { PrismaService } from '../prisma/prisma.service';
import { esTienda } from '../sync/modo';
import { proveedorIA } from './cerebro.service';
import { MotorService, motivoSinReintento } from './motor.service';
import { USUARIO_COMPRAS } from './tipos';

// La API del mapa de los agentes (ADR-017). Un usuario con tenant sólo ve y mueve lo de sus
// sucursales: tareas y bitácora se filtran por la sucursal de su flujo.

const ORDEN_NODOS = ['VENTAS', 'ALMACEN', 'COMPRAS', 'FINANZAS', 'DIRECCION'];
const ULTIMAS = 50;

/** Sucursales que ve el usuario; null es sin restricción. */
type Alcance = number[] | null;

interface Regla { entero: boolean; min: number; max?: number }
const REGLAS: Record<string, Record<string, Regla>> = {
  ALMACEN: { diasEspera: { entero: true, min: 0, max: 365 }, maximoProductos: { entero: true, min: 1, max: 50 } },
  FINANZAS: { reservaMinima: { entero: false, min: 0 }, diasVencimiento: { entero: true, min: 0, max: 365 } },
};

/** De las órdenes del agente, las que esperan a que una persona autorice. */
const porAutorizarDe = (alcance: Alcance): Prisma.OrdenCompraWhereInput => ({
  estatus: 'PENDIENTE_APROBACION',
  creadoPorUsr: { username: USUARIO_COMPRAS },
  ...(alcance ? { sucursalId: { in: alcance } } : {}),
});

const delAlcance = (alcance: Alcance) => (alcance ? { flujo: { sucursalId: { in: alcance } } } : {});

@Injectable()
export class AgentesService {
  constructor(
    private prisma: PrismaService,
    private tenantScope: TenantScopeService,
    private motor: MotorService,
  ) {}

  async mapa(tenantId: number | null) {
    const ia = proveedorIA();
    if (esTienda()) return { ia, disponible: false, nodos: [], conexiones: [], almacenes: [], porAutorizar: 0 };

    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const porAutorizar = await this.prisma.ordenCompra.count({ where: porAutorizarDe(alcance) });
    const [nodos, conexiones, almacenes] = await Promise.all([
      this.nodos(alcance, porAutorizar),
      this.prisma.agenteConexion.findMany({ orderBy: { id: 'asc' }, select: { origen: true, destino: true, activa: true } }),
      this.almacenes(alcance),
    ]);
    return { ia, disponible: true, nodos, conexiones, almacenes, porAutorizar };
  }

  async detalle(clave: string, tenantId: number | null) {
    const nodo = await this.departamento(clave);
    if (!nodo.tieneAgente) return { tareas: [], bitacora: [] };

    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const where = { departamento: clave, ...delAlcance(alcance) };
    const [ultimas, bitacora] = await Promise.all([
      this.prisma.agenteTarea.findMany({ where, orderBy: { id: 'desc' }, take: ULTIMAS, include: { flujo: true } }),
      this.prisma.agenteBitacora.findMany({ where, orderBy: { id: 'desc' }, take: ULTIMAS, include: { flujo: true } }),
    ]);
    // Las de Finanzas por reintentar salen aunque sean más viejas que las últimas 50
    const vistas = ultimas.map((t) => t.id);
    const faltan = clave === 'FINANZAS' ? (await this.finanzasConBorradores(alcance)).filter((id) => !vistas.includes(id)) : [];
    const viejas = faltan.length
      ? await this.prisma.agenteTarea.findMany({ where: { id: { in: faltan } }, orderBy: { id: 'desc' }, include: { flujo: true } })
      : [];
    const tareas = [...ultimas, ...viejas];
    const nombres = await this.nombresDeAlmacen([...tareas, ...bitacora].map((x) => x.flujo.almacenId));
    const reintentables = await this.reintentables(tareas);

    return {
      tareas: tareas.map((t) => ({
        id: t.id,
        flujoId: t.flujoId,
        almacen: nombres.get(t.flujo.almacenId) ?? null,
        estatus: t.estatus,
        intentos: t.intentos,
        error: t.error,
        createdAt: t.createdAt,
        terminadaAt: t.terminadaAt,
        puedeReintentar: reintentables.has(t.id),
      })),
      bitacora: bitacora.map((b) => ({
        id: b.id,
        flujoId: b.flujoId,
        almacen: nombres.get(b.flujo.almacenId) ?? null,
        accion: b.accion,
        explicacion: b.explicacion,
        origen: b.origen,
        datos: b.datos,
        referenciaTipo: b.referenciaTipo,
        referenciaId: b.referenciaId,
        createdAt: b.createdAt,
      })),
    };
  }

  async porAutorizar(tenantId: number | null) {
    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    const ordenes = await this.prisma.ordenCompra.findMany({
      where: porAutorizarDe(alcance),
      orderBy: { id: 'asc' },
      include: {
        proveedor: { select: { razonSocial: true } },
        almacenDestino: { select: { nombre: true } },
        detalles: { orderBy: { id: 'asc' }, include: { producto: { select: { descripcionCorta: true } } } },
      },
    });
    if (!ordenes.length) return [];

    const flujos = await this.prisma.agenteFlujo.findMany({
      where: { solicitudId: { in: ordenes.map((o) => o.solicitudId).filter((id) => id != null) } },
      include: { tareas: { where: { departamento: { in: ['COMPRAS', 'FINANZAS'] } }, select: { departamento: true, salida: true, terminadaAt: true } } },
    });
    const porSolicitud = new Map(flujos.map((f) => [
      f.solicitudId,
      Object.fromEntries(f.tareas.map((t) => [t.departamento, { terminadaAt: t.terminadaAt, salida: (t.salida ?? {}) as any }])),
    ]));

    return ordenes.map((o) => {
      const { COMPRAS: compras, FINANZAS: finanzas } = porSolicitud.get(o.solicitudId) ?? {};
      const d = finanzas?.salida.dictamenes?.find((x: any) => x.ordenId === o.id);
      return {
        ordenId: o.id,
        folio: o.folio,
        proveedor: o.proveedor.razonSocial,
        almacen: o.almacenDestino.nombre,
        total: Number(o.total),
        dictamen: d?.dictamen ?? null,
        explicacion: d?.explicacion ?? null,
        disponible: d?.disponible ?? null,
        queda: d?.queda ?? null,
        // El dinero pudo cambiar desde entonces
        revisadaAt: d ? finanzas.terminadaAt : null,
        renglones: o.detalles.map((r) => ({
          descripcion: r.producto.descripcionCorta,
          cantidad: Number(r.cantidadOrdenada),
          costoUnitario: Number(r.costoUnitario),
          total: Number(r.total),
        })),
        sinProveedor: compras?.salida.sinProveedor ?? [],
        sinCosto: compras?.salida.sinCosto ?? [],
        // La tarea de Compras es una para todas sus órdenes: aquí sólo van los de ésta
        masBaratos: (compras?.salida.masBaratos ?? []).filter((m: any) => o.detalles.some((r) => r.productoId === m.productoId)),
      };
    });
  }

  async revisar(almacenId: number, usuarioId: number, tenantId: number | null) {
    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (alcance) {
      const almacen = await this.prisma.almacen.findUnique({ where: { id: almacenId }, select: { sucursalId: true } });
      if (!almacen || !alcance.includes(almacen.sucursalId)) throw new NotFoundException('Almacén no encontrado');
    }
    return this.motor.iniciar({ almacenId, iniciadoPorId: usuarioId });
  }

  async reintentar(tareaId: number, tenantId: number | null) {
    const alcance = await this.tenantScope.getSucursalIdsForTenant(tenantId);
    if (alcance) {
      const tarea = await this.prisma.agenteTarea.findUnique({ where: { id: tareaId }, include: { flujo: true } });
      if (!tarea || !alcance.includes(tarea.flujo.sucursalId)) throw new NotFoundException('Tarea no encontrada');
    }
    await this.motor.reintentar(tareaId);
    return { ok: true };
  }

  async estado(clave: string, activo: boolean, tenantId: number | null) {
    soloSinTenant(tenantId);
    const nodo = await this.departamento(clave);
    if (activo && !nodo.tieneAgente) throw new BadRequestException(`${nodo.nombre} no tiene un agente que encender`);
    if (activo && esTienda()) throw new BadRequestException('Los agentes sólo corren en el servidor principal');
    await this.prisma.agenteDepartamento.updateMany({ where: { clave }, data: { activo } });
    return this.nodo(clave);
  }

  async pausarTodos(tenantId: number | null) {
    soloSinTenant(tenantId);
    const { count } = await this.prisma.agenteDepartamento.updateMany({ where: { activo: true }, data: { activo: false } });
    return { pausados: count };
  }

  async parametros(clave: string, nuevos: Record<string, unknown>, tenantId: number | null) {
    soloSinTenant(tenantId);
    const nodo = await this.departamento(clave);
    validarParametros(clave, nuevos);
    const parametros = { ...(nodo.parametros as Prisma.JsonObject), ...nuevos } as Prisma.InputJsonObject;
    await this.prisma.agenteDepartamento.updateMany({ where: { clave }, data: { parametros } });
    return this.nodo(clave);
  }

  private async departamento(clave: string) {
    const nodo = await this.prisma.agenteDepartamento.findUnique({ where: { clave } });
    if (!nodo) throw new NotFoundException('Departamento no encontrado');
    return nodo;
  }

  /** Un nodo como sale en el mapa. Sólo para quien no tiene tenant. */
  private async nodo(clave: string) {
    const porAutorizar = await this.prisma.ordenCompra.count({ where: porAutorizarDe(null) });
    return (await this.nodos(null, porAutorizar)).find((n) => n.clave === clave);
  }

  private async nodos(alcance: Alcance, porAutorizar: number) {
    // El error de un flujo que ya tuvo otro después, o de un almacén que ya no participa, no se
    // queda en rojo para siempre. El de Finanzas sí, mientras sus órdenes sigan en borrador:
    // ningún otro flujo las va a mandar a autorizar.
    const [ultimos, conBorradores] = await Promise.all([
      this.prisma.agenteFlujo.groupBy({
        by: ['almacenId'],
        where: { almacenId: { in: await this.motor.almacenesParticipantes() }, ...(alcance ? { sucursalId: { in: alcance } } : {}) },
        _max: { id: true },
      }),
      this.finanzasConBorradores(alcance),
    ]);
    const [departamentos, tareas] = await Promise.all([
      this.prisma.agenteDepartamento.findMany(),
      this.prisma.agenteTarea.findMany({
        where: {
          OR: [
            { estatus: { in: ['PENDIENTE', 'EN_PROCESO'] } },
            { estatus: 'ERROR', flujoId: { in: ultimos.map((u) => u._max.id) } },
            { estatus: 'ERROR', id: { in: conBorradores } },
          ],
          ...delAlcance(alcance),
        },
        select: { departamento: true, estatus: true },
      }),
    ]);
    departamentos.sort((a, b) => ORDEN_NODOS.indexOf(a.clave) - ORDEN_NODOS.indexOf(b.clave));

    return Promise.all(departamentos.map(async (d) => {
      const suyas = tareas.filter((t) => t.departamento === d.clave);
      const cuantas = (estatus: string) => suyas.filter((t) => t.estatus === estatus).length;
      const ultima = await this.prisma.agenteBitacora.findFirst({
        where: { departamento: d.clave, ...delAlcance(alcance) },
        orderBy: { id: 'desc' },
      });
      return {
        clave: d.clave,
        nombre: d.nombre,
        tieneAgente: d.tieneAgente,
        activo: d.activo,
        parametros: d.parametros,
        // Dirección es la persona: lo suyo son las órdenes por autorizar
        pendientes: d.clave === 'DIRECCION' ? porAutorizar : cuantas('PENDIENTE'),
        trabajando: cuantas('EN_PROCESO') > 0,
        errores: cuantas('ERROR'),
        ultimaAccion: ultima
          ? { accion: ultima.accion, explicacion: ultima.explicacion, origen: ultima.origen, createdAt: ultima.createdAt }
          : null,
      };
    }));
  }

  /** Tareas de Finanzas en ERROR, de cualquier flujo, con alguna orden todavía en borrador. */
  private async finanzasConBorradores(alcance: Alcance): Promise<number[]> {
    const enError = await this.prisma.agenteTarea.findMany({
      where: { departamento: 'FINANZAS', estatus: 'ERROR', ...delAlcance(alcance) },
      select: { id: true, entrada: true },
    });
    const ordenesDe = (t: { entrada: Prisma.JsonValue }) => ((t.entrada as { ordenIds?: number[] })?.ordenIds ?? []);
    const borradores = await this.prisma.ordenCompra.findMany({
      where: { id: { in: enError.flatMap(ordenesDe) }, estatus: 'BORRADOR' },
      select: { id: true },
    });
    const vivas = new Set(borradores.map((o) => o.id));
    return enError.filter((t) => ordenesDe(t).some((id) => vivas.has(id))).map((t) => t.id);
  }

  /** Los almacenes que se pueden revisar, para el selector de la pantalla. */
  private async almacenes(alcance: Alcance) {
    const ids = await this.motor.almacenesParticipantes();
    const almacenes = await this.prisma.almacen.findMany({
      where: { id: { in: ids }, ...(alcance ? { sucursalId: { in: alcance } } : {}) },
      orderBy: { id: 'asc' },
      select: { id: true, nombre: true, sucursal: { select: { nombre: true } } },
    });
    return almacenes.map((a) => ({ id: a.id, nombre: a.nombre, sucursal: a.sucursal.nombre }));
  }

  private async nombresDeAlmacen(ids: number[]): Promise<Map<number, string>> {
    const almacenes = await this.prisma.almacen.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, nombre: true },
    });
    return new Map(almacenes.map((a) => [a.id, a.nombre]));
  }

  /** Las tareas que el motor aceptaría reintentar, sin una consulta por tarea. */
  private async reintentables(
    tareas: { id: number; flujoId: number; departamento: string; estatus: string; flujo: { almacenId: number } }[],
  ): Promise<Set<number>> {
    const enError = tareas.filter((t) => t.estatus === 'ERROR');
    if (!enError.length || esTienda()) return new Set();
    const participan = new Set(await this.motor.almacenesParticipantes());
    const flujos = await this.prisma.agenteFlujo.findMany({
      where: {
        almacenId: { in: enError.map((t) => t.flujo.almacenId) },
        OR: [{ estatus: 'EN_CURSO' }, { id: { gt: Math.min(...enError.map((t) => t.flujoId)) } }],
      },
      select: { id: true, almacenId: true, estatus: true },
    });
    return new Set(
      enError
        .filter((t) => {
          const delAlmacen = flujos.filter((f) => f.almacenId === t.flujo.almacenId);
          return participan.has(t.flujo.almacenId) && !motivoSinReintento(t.departamento, {
            enCurso: delAlmacen.some((f) => f.estatus === 'EN_CURSO'),
            hayPosterior: delAlmacen.some((f) => f.id > t.flujoId),
          });
        })
        .map((t) => t.id),
    );
  }
}

/** Encender, pausar y los parámetros son de todas las sucursales. */
function soloSinTenant(tenantId: number | null) {
  if (tenantId) throw new ForbiddenException('Los agentes son de todas las sucursales: los cambia un usuario sin tenant');
}

function validarParametros(clave: string, parametros: Record<string, unknown>) {
  const reglas = REGLAS[clave] ?? {};
  for (const [nombre, valor] of Object.entries(parametros)) {
    if (!Object.prototype.hasOwnProperty.call(reglas, nombre)) {
      throw new BadRequestException(`${clave} no tiene el parámetro "${nombre}"`);
    }
    const { entero, min, max = Infinity } = reglas[nombre];
    const valido = typeof valor === 'number' && (entero ? Number.isInteger(valor) : Number.isFinite(valor)) && valor >= min && valor <= max;
    if (!valido) {
      const rango = max === Infinity ? `mayor o igual a ${min}` : `entre ${min} y ${max}`;
      throw new BadRequestException(`"${nombre}" debe ser un número${entero ? ' entero' : ''} ${rango}`);
    }
  }
}
