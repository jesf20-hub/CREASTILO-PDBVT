import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Interval, SchedulerRegistry } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { CronJob } from 'cron'; // Llega con @nestjs/schedule; a propósito no está en package.json
import { PrismaService } from '../prisma/prisma.service';
import { esTienda } from '../sync/modo';
import { AgenteAlmacen } from './agente-almacen';
import { AgenteCompras } from './agente-compras';
import { AgenteFinanzas } from './agente-finanzas';
import { Agente, Contexto, Decision, Resultado } from './tipos';

const MAX_INTENTOS = 3;
const MINUTOS_ATORADA = 10;
/** Una orden de 50 renglones no cabe en los 5 s que Prisma da por omisión. */
const TIEMPOS = { maxWait: 10_000, timeout: 30_000 };

/** Reintentar no la arregla: la tarea pasa directo a ERROR. */
class FallaDefinitiva extends Error {}
/** Otro proceso se quedó con la tarea: lo hecho aquí se deshace y no cuenta como error. */
class TareaPerdida extends Error {}

/** Una tarea en proceso. `tomadaAt` dice de quién es: si cambió, ya es de otro. */
interface Tomada { id: number; flujoId: number; departamento: string; entrada: Prisma.JsonValue; intentos: number; tomadaAt: Date }

/**
 * El motor de los agentes por departamento (ADR-017): una cola en PostgreSQL que mueve las
 * tareas por el grafo. Lo que crea un agente, su bitácora y el aviso al siguiente se guardan
 * en una sola transacción, así que reintentar no duplica.
 */
@Injectable()
export class MotorService implements OnModuleInit {
  private readonly logger = new Logger(MotorService.name);
  private readonly agentes: Map<string, Agente>;
  private ocupado = false;
  /** La última vuelta del intervalo falló, y ya se registró. */
  private fallando = false;

  constructor(
    private prisma: PrismaService,
    private horarios: SchedulerRegistry,
    almacen: AgenteAlmacen,
    compras: AgenteCompras,
    finanzas: AgenteFinanzas,
  ) {
    this.agentes = new Map<string, Agente>([['ALMACEN', almacen], ['COMPRAS', compras], ['FINANZAS', finanzas]]);
  }

  /**
   * Con @Cron la zona se leería al importar este archivo, antes de que ConfigModule cargue
   * backend/.env, y TZ_NEGOCIO no se vería. Al apagar, ScheduleModule también quita este horario.
   */
  onModuleInit() {
    if (esTienda()) return;
    this.horarios.addCronJob('agentes-resurtido', CronJob.from({
      cronTime: '0 6 * * *',
      timeZone: process.env.TZ_NEGOCIO || 'America/Chihuahua',
      onTick: () => this.iniciarDelDia().catch((e) => this.registrar('No se pudo iniciar el resurtido del día', e)),
      start: true,
    }));
  }

  /** Inicia el resurtido de un almacén, o devuelve el que ya tiene en curso y en qué departamento va. */
  async iniciar(p: { almacenId: number; iniciadoPorId: number | null }): Promise<{ flujoId: number; nuevo: boolean; departamento: string | null }> {
    exigirPrincipal();
    return this.prisma.$transaction(async (tx) => {
      await apartarAlmacen(tx, p.almacenId);
      const almacen = await exigirAlmacen(tx, p.almacenId);
      const enCurso = await flujoEnCurso(tx, p.almacenId);
      if (enCurso) {
        const tarea = await tx.agenteTarea.findFirst({ where: { flujoId: enCurso.id, estatus: { in: ['PENDIENTE', 'EN_PROCESO'] } } });
        return { flujoId: enCurso.id, nuevo: false, departamento: tarea?.departamento ?? null };
      }

      const flujo = await tx.agenteFlujo.create({
        data: { sucursalId: almacen.sucursalId, almacenId: almacen.id, iniciadoPorId: p.iniciadoPorId },
      });
      await tx.agenteTarea.create({ data: { flujoId: flujo.id, departamento: 'ALMACEN', entrada: {} } });
      await cancelarAbandonadas(tx, p.almacenId);
      return { flujoId: flujo.id, nuevo: true, departamento: 'ALMACEN' };
    });
  }

  /** Almacenes a los que se les puede comprar desde este servidor; las camionetas se surten de su bodega. */
  async almacenesParticipantes(): Promise<number[]> {
    const conServidor = await this.prisma.sucursalSync.findMany({ where: { activo: true }, select: { sucursalId: true } });
    const almacenes = await this.prisma.almacen.findMany({
      where: {
        activo: true,
        tipo: { not: 'VEHICULO' },
        sucursal: { activo: true },
        sucursalId: { notIn: conServidor.map((s) => s.sucursalId) },
      },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    return almacenes.map((a) => a.id);
  }

  /** El resurtido de cada mañana: un flujo por almacén, y si uno falla siguen los demás. */
  async iniciarDelDia(): Promise<void> {
    if (esTienda()) return;
    const almacen = await this.prisma.agenteDepartamento.findUnique({ where: { clave: 'ALMACEN' } });
    if (!almacen?.activo) return;
    for (const almacenId of await this.almacenesParticipantes()) {
      try {
        await this.iniciar({ almacenId, iniciadoPorId: null });
      } catch (e) {
        this.registrar(`No se pudo iniciar el resurtido del almacén ${almacenId}`, e);
      }
    }
  }

  /** Regresa a la cola una tarea en ERROR, con sus intentos completos. */
  async reintentar(tareaId: number): Promise<void> {
    exigirPrincipal();
    const tarea = await this.prisma.agenteTarea.findUnique({ where: { id: tareaId } });
    if (!tarea) throw new NotFoundException('Tarea no encontrada');
    const { almacenId } = await this.prisma.agenteFlujo.findUnique({ where: { id: tarea.flujoId } });
    await this.prisma.$transaction(async (tx) => {
      await apartarAlmacen(tx, almacenId);
      await exigirAlmacen(tx, almacenId);
      const { count } = await tx.agenteTarea.updateMany({
        where: { id: tareaId, estatus: 'ERROR' },
        data: { estatus: 'PENDIENTE', intentos: 0, error: null },
      });
      if (!count) throw new BadRequestException('Sólo se puede reintentar una tarea en ERROR');
      const motivo = motivoSinReintento(tarea.departamento, {
        enCurso: !!(await flujoEnCurso(tx, almacenId)),
        hayPosterior: !!(await tx.agenteFlujo.findFirst({ where: { almacenId, id: { gt: tarea.flujoId } } })),
      });
      if (motivo) throw new BadRequestException(motivo);
      await tx.agenteFlujo.updateMany({ where: { id: tarea.flujoId }, data: { estatus: 'EN_CURSO' } });
    });
  }

  /** Sin las tablas o sin base falla cada 10 s: se registra una vez hasta que se recupera. */
  @Interval(10_000)
  async revisarCola(): Promise<void> {
    // La vuelta que sigue corriendo es la que dirá si falló
    if (this.ocupado) return;
    try {
      await this.procesarPendientes();
      if (this.fallando) this.logger.log('La cola de los agentes volvió a funcionar');
      this.fallando = false;
    } catch (e) {
      if (!this.fallando) this.registrar('No se pudo revisar la cola de los agentes; no se repite este aviso hasta que se recupere', e);
      this.fallando = true;
    }
  }

  /** Vacía la cola, una tarea a la vez, y dice cuántas terminó. */
  async procesarPendientes(): Promise<number> {
    if (esTienda() || this.ocupado) return 0;
    this.ocupado = true;
    try {
      await this.rescatarAtoradas();
      let terminadas = 0;
      // La que falla o se pausa espera a la siguiente vuelta: no gasta sus tres intentos de golpe
      const vistas: number[] = [];
      for (;;) {
        const tarea = await this.siguientePendiente(vistas);
        if (!tarea) return terminadas;
        vistas.push(tarea.id);
        const tomada = await this.tomar(tarea);
        if (tomada && (await this.ejecutar(tomada))) terminadas++;
      }
    } finally {
      this.ocupado = false;
    }
  }

  /** Tareas que se quedaron a medias porque el servidor se apagó. */
  private async rescatarAtoradas() {
    const atoradas = await this.prisma.agenteTarea.findMany({
      where: { estatus: 'EN_PROCESO', tomadaAt: { lt: new Date(Date.now() - MINUTOS_ATORADA * 60_000) } },
    });
    for (const t of atoradas) {
      this.logger.warn(`La tarea ${t.id} (${t.departamento}) llevaba más de ${MINUTOS_ATORADA} minutos en proceso`);
      await this.soltarConError(t, `Se interrumpió: pasaron más de ${MINUTOS_ATORADA} minutos sin terminar`, false);
    }
  }

  private async siguientePendiente(vistas: number[]) {
    const activos = await this.prisma.agenteDepartamento.findMany({
      where: { activo: true, clave: { in: [...this.agentes.keys()] } },
      select: { clave: true },
    });
    return this.prisma.agenteTarea.findFirst({
      where: { estatus: 'PENDIENTE', departamento: { in: activos.map((d) => d.clave) }, id: { notIn: vistas } },
      orderBy: { id: 'asc' },
    });
  }

  /**
   * Tomarla ya cuenta como intento, para que un servidor que se cae siempre en la misma
   * tarea también llegue al límite. La hora sale de JS: con NOW() traería microsegundos,
   * que Date no guarda, y después no coincidiría. Null si otro proceso la ganó.
   */
  private async tomar(t: Omit<Tomada, 'tomadaAt'>): Promise<Tomada | null> {
    const tomadaAt = new Date();
    const { count } = await this.prisma.agenteTarea.updateMany({
      where: { id: t.id, estatus: 'PENDIENTE', intentos: t.intentos },
      data: { estatus: 'EN_PROCESO', tomadaAt, intentos: { increment: 1 } },
    });
    return count ? { ...t, tomadaAt, intentos: t.intentos + 1 } : null;
  }

  /** Reúne y decide fuera de la transacción, porque la IA puede tardar. True si la tarea terminó. */
  private async ejecutar(t: Tomada): Promise<boolean> {
    try {
      const agente = this.agentes.get(t.departamento);
      const ctx = await this.contexto(t);
      const hechos = await agente.reunir(t.entrada, ctx);
      const decision = await agente.decidir(hechos, ctx);
      return await this.guardar(t, agente, hechos, decision, ctx);
    } catch (e) {
      if (e instanceof TareaPerdida) {
        this.logger.warn(`La tarea ${t.id} (${t.departamento}) ya la tomó otro proceso; no se guardó nada`);
        return false;
      }
      this.registrar(`Falló la tarea ${t.id} (${t.departamento}), intento ${t.intentos}`, e);
      await this.soltarConError(t, mensajeCorto(e), e instanceof FallaDefinitiva);
      return false;
    }
  }

  private async contexto(t: Tomada): Promise<Contexto> {
    const [flujo, nodo] = await Promise.all([
      this.prisma.agenteFlujo.findUnique({ where: { id: t.flujoId } }),
      this.prisma.agenteDepartamento.findUnique({ where: { clave: t.departamento } }),
    ]);
    if (!nodo?.usuarioId) {
      throw new FallaDefinitiva(`El agente de ${t.departamento} no tiene usuario de sistema; vuelve a sembrar los agentes`);
    }
    return {
      flujoId: flujo.id,
      sucursalId: flujo.sucursalId,
      almacenId: flujo.almacenId,
      usuarioId: nodo.usuarioId,
      parametros: (nodo.parametros ?? {}) as Record<string, number>,
    };
  }

  /** Aplica y avisa al siguiente, todo o nada. False si pausaron al agente mientras decidía. */
  private guardar(t: Tomada, agente: Agente, hechos: unknown, decision: Decision<unknown>, ctx: Contexto): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      // FOR SHARE: una pausa ya confirmada se ve aquí, y una nueva espera a que esto termine
      const [nodo] = await tx.$queryRaw<{ activo: boolean }[]>`
        SELECT activo FROM agentes_departamentos WHERE clave = ${t.departamento} FOR SHARE`;
      if (!nodo?.activo) {
        await tx.agenteTarea.updateMany({
          where: siguePropia(t),
          data: { estatus: 'PENDIENTE', tomadaAt: null, intentos: { decrement: 1 } },
        });
        return false;
      }

      const resultado = await agente.aplicar(tx, hechos, decision, ctx);
      const salida = resultado.salida as Prisma.InputJsonObject;
      const { count } = await tx.agenteTarea.updateMany({
        where: siguePropia(t),
        data: { estatus: 'TERMINADA', salida, error: null, terminadaAt: new Date() },
      });
      if (!count) throw new TareaPerdida();

      await tx.agenteBitacora.create({
        data: {
          flujoId: t.flujoId,
          departamento: t.departamento,
          accion: recortar(resultado.resumen, 255),
          explicacion: resultado.explicacion ?? decision.explicacion,
          origen: resultado.explicacion ? 'REGLAS' : decision.origen,
          datos: salida,
          ...documento(resultado.salida),
        },
      });
      await this.pasar(tx, t, resultado);
      return true;
    }, TIEMPOS);
  }

  /** Le pasa el trabajo al siguiente nodo, sólo por una conexión activa del grafo. */
  private async pasar(tx: Prisma.TransactionClient, t: Tomada, { salida, siguiente }: Resultado) {
    if (siguiente) {
      const { destino } = siguiente;
      const conexion = await tx.agenteConexion.findFirst({ where: { origen: t.departamento, destino, activa: true } });
      if (!conexion) throw new FallaDefinitiva(`No hay una conexión activa de ${t.departamento} a ${destino}`);
      if (destino !== 'DIRECCION') {
        await tx.agenteTarea.create({
          data: { flujoId: t.flujoId, departamento: destino, entrada: siguiente.entrada as Prisma.InputJsonObject },
        });
      }
    }
    const solicitud = typeof salida.solicitudId === 'number' ? { solicitudId: salida.solicitudId } : {};
    const fin = !siguiente ? 'SIN_NOVEDAD' : siguiente.destino === 'DIRECCION' ? 'ESPERANDO_AUTORIZACION' : null;
    await tx.agenteFlujo.updateMany({
      where: { id: t.flujoId },
      data: { ...solicitud, ...(fin ? { estatus: fin, terminadoAt: new Date() } : {}) },
    });
  }

  /** De vuelta a la cola, o a ERROR si ya no le quedan intentos. No toca una tarea que ya es de otro. */
  private async soltarConError(t: Omit<Tomada, 'entrada'>, error: string, definitivo: boolean) {
    const estatus = definitivo || t.intentos >= MAX_INTENTOS ? 'ERROR' : 'PENDIENTE';
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.agenteTarea.updateMany({ where: siguePropia(t), data: { estatus, error, tomadaAt: null } });
      if (!count || estatus !== 'ERROR') return;
      await tx.agenteFlujo.updateMany({ where: { id: t.flujoId }, data: { estatus: 'ERROR' } });
      await tx.agenteBitacora.create({
        data: { flujoId: t.flujoId, departamento: t.departamento, accion: 'La tarea quedó en error', explicacion: error, origen: 'REGLAS' },
      });
    });
  }

  private registrar(que: string, e: any) {
    this.logger.error(`${que}: ${e?.message ?? e}`, e?.stack);
  }
}

/**
 * Por qué una tarea en ERROR ya no se puede reintentar, o null si sí se puede. La usan el
 * motor y la pantalla; además, el almacén debe seguir participando.
 */
export function motivoSinReintento(departamento: string, { enCurso, hayPosterior }: { enCurso: boolean; hayPosterior: boolean }): string | null {
  if (enCurso) return 'El almacén ya tiene otro flujo en curso; espera a que termine';
  // El flujo posterior ya volvió a pedir lo mismo: repetir éste duplicaría las órdenes. Con
  // Finanzas no pasa, porque sus órdenes en borrador ya contaban como en camino.
  if (departamento !== 'FINANZAS' && hayPosterior) {
    return 'El almacén ya tuvo una revisión más reciente; usa "Revisar ahora" en vez de reintentar ésta';
  }
  return null;
}

const siguePropia = (t: { id: number; tomadaAt: Date }) => ({ id: t.id, estatus: 'EN_PROCESO', tomadaAt: t.tomadaAt });

function exigirPrincipal() {
  if (esTienda()) throw new BadRequestException('Los agentes sólo corren en el servidor principal');
}

/** Dos clics a la vez en el mismo almacén pasan de uno en uno. */
async function apartarAlmacen(tx: Prisma.TransactionClient, almacenId: number) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(7017, ${almacenId}::int)`;
}

const flujoEnCurso = (tx: Prisma.TransactionClient, almacenId: number) =>
  tx.agenteFlujo.findFirst({ where: { almacenId, estatus: 'EN_CURSO' } });

/**
 * Cancela las solicitudes que dejaron a medias los flujos en ERROR: el nuevo vuelve a pedir lo
 * que falte. Sólo las de los agentes (las enlaza el flujo) y sin órdenes vivas.
 */
async function cancelarAbandonadas(tx: Prisma.TransactionClient, almacenId: number) {
  const flujos = await tx.agenteFlujo.findMany({
    where: { almacenId, estatus: 'ERROR', solicitudId: { not: null } },
    select: { solicitudId: true },
  });
  if (!flujos.length) return;
  const ids = flujos.map((f) => f.solicitudId);
  const vivas = await tx.ordenCompra.findMany({
    where: { solicitudId: { in: ids }, estatus: { not: 'CANCELADA' } },
    select: { solicitudId: true },
  });
  const conOrden = new Set(vivas.map((o) => o.solicitudId));
  await tx.solicitudCompra.updateMany({
    where: { id: { in: ids.filter((id) => !conOrden.has(id)) }, estatus: { in: ['PENDIENTE_APROBACION', 'APROBADA'] } },
    data: { estatus: 'CANCELADA', motivoRechazo: 'La reemplazó una revisión nueva del almacén: la anterior terminó en error' },
  });
}

/** El almacén, si cumple lo mismo que pide `almacenesParticipantes`. */
async function exigirAlmacen(tx: Prisma.TransactionClient, id: number) {
  const almacen = await tx.almacen.findUnique({ where: { id }, include: { sucursal: { select: { activo: true } } } });
  if (!almacen) throw new NotFoundException('Almacén no encontrado');
  if (!almacen.activo || !almacen.sucursal.activo) throw new BadRequestException('El almacén o su sucursal están inactivos');
  if (almacen.tipo === 'VEHICULO') throw new BadRequestException('Una camioneta se surte de su bodega, no con compras');
  const conServidor = await tx.sucursalSync.findFirst({ where: { sucursalId: almacen.sucursalId, activo: true } });
  if (conServidor) throw new BadRequestException('La sucursal tiene servidor propio: sus compras se hacen en la tienda');
  return almacen;
}

/** El documento que creó el agente, cuando es uno solo. */
function documento({ solicitudId, ordenIds }: Record<string, unknown>) {
  if (typeof solicitudId === 'number') return { referenciaTipo: 'SOLICITUD_COMPRA', referenciaId: solicitudId };
  if (Array.isArray(ordenIds) && ordenIds.length === 1) return { referenciaTipo: 'ORDEN_COMPRA', referenciaId: ordenIds[0] as number };
  return {};
}

const recortar = (texto: string, largo: number) => (texto.length > largo ? `${texto.slice(0, largo - 1)}…` : texto);

/** Lo que se ve en pantalla: sin SQL ni datos de conexión. El error completo va al registro. */
function mensajeCorto(e: any): string {
  if (String(e?.name).startsWith('PrismaClient')) {
    return `Error de la base de datos${e.code ? ` (${e.code})` : ''}; el detalle está en el registro del servidor`;
  }
  const mensaje = String(e?.message || e);
  if (/:\/\/|\b(select|insert|update|delete)\b|\b(host|user|password|pwd)\s*=/i.test(mensaje)) return 'Error interno; el detalle está en el registro del servidor';
  return recortar(mensaje, 500);
}
