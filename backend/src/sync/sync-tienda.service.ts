import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { esTienda, fijarPisoFolios, rangoIds, sucursalDeTienda, validarModo } from './modo';
import { fijarSaldosTienda } from './credito-compartido';
import {
  Cursor, LOTE_SUBIDA, TABLAS_BAJADA, TABLAS_SUBIDA, TablaSubida, conTraslape, cursorDe, datosBajada, despuesDe,
  sinCampos, soloColumnas,
} from './tablas';

const VERSION = 'fase4-sync-1';
/** Cada cuánto intenta sincronizar (ERP_SYNC_SEGUNDOS, 60 por omisión). */
const intervaloMs = () => Math.max(10, parseInt(process.env.ERP_SYNC_SEGUNDOS || '60', 10) || 60) * 1000;

interface EstadoGuardado {
  ultimaBajada?: string | null;
  ultimaSubida?: string | null;
  ultimoIntento?: string | null;
  ultimoError?: string | null;
  inicialHecho?: boolean;
}

class ErrorNube extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/**
 * Lado de la tienda (ERP_MODO=TIENDA): trabaja con su propia base y, cuando hay
 * internet, baja catálogos del principal y sube sus ventas, lotes, movimientos, mermas,
 * existencias, cortes y clientes nuevos. Ver docs/vault/Decisiones/ADR-014-fase-4-avanzado.md
 */
@Injectable()
export class SyncTiendaService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(SyncTiendaService.name);
  private timer: NodeJS.Timeout | null = null;
  private enCurso: Promise<unknown> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  private get db(): any {
    return this.prisma as any;
  }

  async onModuleInit() {
    if (!esTienda()) return;
    validarModo();
    await this.prepararIds();
    fijarPisoFolios(await this.leer<Record<string, number>>('folios_piso', {}));
    // La primera vuelta siempre: una tienda recién instalada no tiene usuarios hasta
    // que baja el catálogo. ERP_SYNC_AUTO=0 sólo apaga la repetición (pruebas).
    setTimeout(() => void this.sincronizar(), 1000).unref();
    if (process.env.ERP_SYNC_AUTO === '0') return;
    this.timer = setInterval(() => void this.sincronizar(), intervaloMs());
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private get sucursalId(): number {
    const s = sucursalDeTienda();
    if (!s) throw new Error('Este servidor no está en modo TIENDA');
    return s;
  }

  /**
   * Mueve cada secuencia de id al rango de esta sucursal, para que lo que se cree aquí
   * no choque con lo del principal ni con otra tienda. Se repite en cada arranque.
   */
  async prepararIds(maximos: Record<string, number> = {}) {
    const { desde, hasta } = rangoIds(this.sucursalId);
    const tablas: { tabla: string; secuencia: string }[] = await this.prisma.$queryRawUnsafe(`
      SELECT c.table_name AS tabla, pg_get_serial_sequence(quote_ident(c.table_name), 'id') AS secuencia
      FROM information_schema.columns c
      WHERE c.table_schema = 'public' AND c.column_name = 'id' AND c.column_default LIKE 'nextval(%'`);
    for (const { tabla, secuencia } of tablas) {
      if (!secuencia) continue;
      const nombre = `"${tabla.replace(/"/g, '""')}"`;
      // Lo que ya existe en el principal (maximos) cuenta aunque aquí no esté.
      const remoto = Number.isInteger(maximos[tabla]) && maximos[tabla] >= desde && maximos[tabla] < hasta ? maximos[tabla] : desde - 1;
      await this.prisma.$executeRawUnsafe(
        `SELECT setval($1::regclass, GREATEST(COALESCE((SELECT MAX(id) FROM ${nombre} WHERE id >= $2 AND id < $3), $2 - 1), $4))`,
        secuencia, desde, hasta, remoto,
      );
    }
    this.logger.log(`Tienda de la sucursal ${this.sucursalId}: ids desde ${desde} (${tablas.length} tablas)`);
  }

  // ─── Estado ────────────────────────────────────────────────────────────────

  private async leer<T>(clave: string, porOmision: T): Promise<T> {
    const r = await this.prisma.syncEstado.findUnique({ where: { clave } });
    return (r?.valor as T) ?? porOmision;
  }

  private async guardar(clave: string, valor: unknown) {
    await this.prisma.syncEstado.upsert({ where: { clave }, create: { clave, valor: valor as any }, update: { valor: valor as any } });
  }

  private async anotar(cambios: Partial<EstadoGuardado>) {
    const actual = await this.leer<EstadoGuardado>('estado', {});
    await this.guardar('estado', { ...actual, ...cambios });
  }

  async estado() {
    if (!esTienda()) return { modo: 'NUBE' as const };
    const e = await this.leer<EstadoGuardado>('estado', {});
    let servidor: string;
    try {
      servidor = new URL(process.env.ERP_NUBE_URL || '').host;
    } catch {
      servidor = '';
    }
    return {
      modo: 'TIENDA' as const,
      sucursalId: this.sucursalId,
      servidor,
      sincronizando: !!this.enCurso,
      ultimaBajada: e.ultimaBajada ?? null,
      ultimaSubida: e.ultimaSubida ?? null,
      ultimoIntento: e.ultimoIntento ?? null,
      ultimoError: e.ultimoError ?? null,
      inicialHecho: !!e.inicialHecho,
      pendientes: await this.pendientes(),
    };
  }

  // ─── Ciclo ─────────────────────────────────────────────────────────────────

  /** Un ciclo completo: bajar y luego subir. Si ya hay uno corriendo, espera ese. */
  async sincronizar() {
    if (!esTienda()) return { modo: 'NUBE' as const };
    if (!this.enCurso) {
      this.enCurso = this.ciclo().finally(() => {
        this.enCurso = null;
      });
    }
    await this.enCurso;
    return this.estado();
  }

  private async ciclo() {
    const ahora = () => new Date().toISOString();
    await this.anotar({ ultimoIntento: ahora() });
    let error: string | null = null;
    try {
      await this.bajar();
      await this.anotar({ ultimaBajada: ahora() });
      await this.subir();
      await this.anotar({ ultimaSubida: ahora(), ultimoError: null });
    } catch (e: any) {
      error = e instanceof ErrorNube ? e.message : `${e?.message ?? e}`;
      this.logger.warn(`Sincronización: ${error}`);
      await this.anotar({ ultimoError: error.slice(0, 1000) });
    }
    // Avisar al principal cuánto falta y si hubo error; sin conexión, no se puede.
    try {
      await this.pedir('latido', { pendientes: await this.pendientes(), error, version: VERSION });
    } catch {
      /* sin conexión */
    }
  }

  private async pedir(ruta: string, cuerpo: unknown): Promise<any> {
    const base = (process.env.ERP_NUBE_URL || '').replace(/\/+$/, '');
    let resp: Awaited<ReturnType<typeof fetch>>;
    try {
      resp = await fetch(`${base}/api/v1/sync/nube/${ruta}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Sucursal': String(this.sucursalId),
          'X-Sync-Token': process.env.ERP_SYNC_TOKEN || '',
        },
        body: JSON.stringify(cuerpo),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (e: any) {
      throw new ErrorNube(`Sin conexión con el servidor principal (${e?.cause?.code ?? e?.name ?? 'error de red'})`, 0);
    }
    const texto = await resp.text();
    let json: any;
    try {
      json = texto ? JSON.parse(texto) : null;
    } catch {
      json = null;
    }
    if (!resp.ok) {
      const msg = Array.isArray(json?.message) ? json.message.join('; ') : json?.message;
      throw new ErrorNube(`El principal respondió ${resp.status}: ${msg || texto.slice(0, 200) || resp.statusText}`, resp.status);
    }
    return json && typeof json === 'object' && 'success' in json && 'data' in json ? json.data : json;
  }

  // ─── Bajada ────────────────────────────────────────────────────────────────

  private async bajar() {
    const cursores = await this.leer<Record<string, Cursor | null>>('cursores_bajada', {});
    // Una vez: bajar otra vez todos los clientes para tomar el saldo compartido (ADR-019).
    const compartido = await this.leer<boolean>('credito_compartido', false);
    if (!compartido) delete cursores.clientes;
    let inicial = !(await this.leer<EstadoGuardado>('estado', {})).inicialHecho;
    // El primer viaje del ciclo repasa un poco hacia atrás (ver TRASLAPE_MS).
    let envio: Record<string, Cursor | null> = Object.fromEntries(Object.entries(cursores).map(([k, c]) => [k, conTraslape(c)]));
    for (let vuelta = 0; vuelta < 200; vuelta++) {
      const resp = await this.pedir('bajar', { cursores: envio, inicial });
      await this.aplicarBajada(resp);
      if (resp.arranque) {
        await this.prepararIds(resp.arranque.maximos ?? {});
        await this.guardar('folios_piso', resp.arranque.folios ?? {});
        fijarPisoFolios(resp.arranque.folios ?? {});
      }
      for (const t of resp.tablas ?? []) if (t.cursor) cursores[t.nombre] = t.cursor;
      await this.guardar('cursores_bajada', cursores);
      if (inicial) {
        await this.anotar({ inicialHecho: true });
        inicial = false;
      }
      if (!(resp.tablas ?? []).some((t: any) => t.mas)) {
        if (!compartido) await this.guardar('credito_compartido', true);
        return;
      }
      envio = { ...cursores };
    }
  }

  /** Guarda en la tienda, en orden, lo que bajó; devuelve cuántas filas por tabla. */
  async aplicarBajada(resp: { tablas?: any[]; arranque?: { lotes: any[]; inventario: any[] } | null }) {
    const porNombre = new Map<string, any>((resp.tablas ?? []).map((t) => [t.nombre, t]));
    const conteo: Record<string, number> = {};
    const pendientesDiferidos: { modelo: string; id: number; campo: string; valor: number; destino: string }[] = [];

    await this.prisma.$transaction(async (tx) => {
      const db = tx as any;
      for (const t of TABLAS_BAJADA) {
        const datos = porNombre.get(t.nombre);
        if (!datos) continue;
        const filas: any[] = Array.isArray(datos.filas) ? datos.filas : [];
        const fuera: { id: number; saldoFuera: number }[] = [];
        for (const cruda of filas) {
          if (t.nombre === 'clientes' && typeof cruda?.saldoFuera === 'number' && Number.isFinite(cruda.saldoFuera)) {
            fuera.push({ id: cruda.id, saldoFuera: cruda.saldoFuera });
          }
          const fila = soloColumnas(t.modelo, cruda);
          const { create, update } = datosBajada(t, fila);
          await db[t.modelo].upsert({ where: { id: fila.id }, create, update });
          for (const d of t.diferidos ?? []) {
            if (fila[d.campo] != null) pendientesDiferidos.push({ modelo: t.modelo, id: fila.id, campo: d.campo, valor: fila[d.campo], destino: d.modelo });
            else await db[t.modelo].update({ where: { id: fila.id }, data: { [d.campo]: null } });
          }
        }
        // Un principal viejo no manda saldoFuera: entonces el saldo queda como estaba.
        await fijarSaldosTienda(db, this.sucursalId, fuera);
        conteo[t.nombre] = filas.length;
        if (t.espejo) {
          const vigentes: number[] | undefined = t.porFecha ? datos.vigentes : filas.map((f) => f.id);
          if (Array.isArray(vigentes)) await db[t.modelo].deleteMany({ where: { id: { notIn: vigentes } } });
        }
      }
      // Llaves que apuntan a filas que pudieron llegar después (responsable del almacén,
      // categoría padre): se ponen al final, si la fila destino ya existe.
      for (const p of pendientesDiferidos) {
        const existe = await db[p.destino].findUnique({ where: { id: p.valor }, select: { id: true } });
        if (existe) await db[p.modelo].update({ where: { id: p.id }, data: { [p.campo]: p.valor } });
      }
      if (resp.arranque) {
        for (const cruda of resp.arranque.lotes ?? []) {
          const f = soloColumnas('productoLote', cruda);
          await db.productoLote.upsert({ where: { id: f.id }, create: f, update: sinCampos(f, ['id']) });
        }
        for (const cruda of resp.arranque.inventario ?? []) {
          const f = soloColumnas('inventario', cruda);
          await db.inventario.upsert({
            where: { productoId_almacenId: { productoId: f.productoId, almacenId: f.almacenId } },
            create: f, update: sinCampos(f, ['id', 'productoId', 'almacenId']),
          });
        }
        conteo.arranqueLotes = resp.arranque.lotes?.length ?? 0;
        conteo.arranqueInventario = resp.arranque.inventario?.length ?? 0;
      }
    }, { timeout: 300_000, maxWait: 10_000 });
    return conteo;
  }

  // ─── Subida ────────────────────────────────────────────────────────────────

  private async almacenes(): Promise<number[]> {
    const a = await this.prisma.almacen.findMany({ where: { sucursalId: this.sucursalId }, select: { id: true } });
    return a.map((x) => x.id);
  }

  /** Qué filas de una tabla tocan subir después del cursor: modelo, filtro y orden. */
  async consultaSubida(tabla: TablaSubida, cursor: Cursor | null) {
    const s = this.sucursalId;
    const { desde, hasta } = rangoIds(s);
    const propios = { id: { gte: desde, lt: hasta } };
    const despues = despuesDe(cursor);
    const porFecha = [{ updatedAt: 'asc' }, { id: 'asc' }];
    const deAlmacenes = { almacenId: { in: await this.almacenes() } };
    switch (tabla) {
      case 'clientes':
        return { modelo: 'cliente', where: { AND: [despues, propios] }, orderBy: porFecha, omitir: ['saldoActual', 'saldoVencido'] };
      case 'cuentasCobrar':
        // Sus abonos viajan con ella; un abono o devolución cambia la cuenta y la vuelve a subir.
        return { modelo: 'cuentaCobrar', where: { AND: [despues, propios] }, orderBy: porFecha, include: { abonos: true } };
      case 'lotes':
        return { modelo: 'productoLote', where: { AND: [despues, deAlmacenes] }, orderBy: porFecha };
      case 'ventas':
        return {
          modelo: 'venta', where: { AND: [despues, propios, { sucursalId: s }] }, orderBy: porFecha,
          include: { detalles: { include: { componentes: true } }, pagos: true },
        };
      case 'movimientos':
        // Sin updatedAt: avanzan por id (sólo se agregan, nunca cambian).
        return { modelo: 'movimientoInventario', where: { AND: [despuesDe(cursor ? { t: null, id: cursor.id } : null), propios, deAlmacenes] }, orderBy: [{ id: 'asc' }] };
      case 'mermas':
        // Antes no subían y la utilidad real de la nube salía más alta (ADR-016).
        return { modelo: 'merma', where: { AND: [despues, propios, deAlmacenes] }, orderBy: porFecha };
      case 'inventario':
        return { modelo: 'inventario', where: { AND: [despues, deAlmacenes] }, orderBy: porFecha };
      case 'cortes':
        return { modelo: 'corteCaja', where: { AND: [despues, propios, { sucursalId: s }] }, orderBy: porFecha };
    }
  }

  async filasSubida(tabla: TablaSubida, cursor: Cursor | null, cuantas = LOTE_SUBIDA): Promise<any[]> {
    const q: any = await this.consultaSubida(tabla, cursor);
    const filas = await this.db[q.modelo].findMany({ where: q.where, orderBy: q.orderBy, take: cuantas, ...(q.include ? { include: q.include } : {}) });
    return q.omitir ? filas.map((f: any) => sinCampos(f, q.omitir)) : filas;
  }

  private async subir() {
    const cursores = await this.leer<Record<string, Cursor | null>>('cursores_subida', {});
    // El orden importa: los clientes y lotes antes que las ventas que los usan.
    for (const tabla of TABLAS_SUBIDA) {
      let cursor = conTraslape(cursores[tabla]);
      for (let vuelta = 0; vuelta < 10_000; vuelta++) {
        const filas = await this.filasSubida(tabla, cursor);
        if (!filas.length) break;
        await this.pedir('subir', { tabla, filas });
        cursor = cursorDe(filas[filas.length - 1]);
        cursores[tabla] = cursor;
        await this.guardar('cursores_subida', cursores);
        if (filas.length < LOTE_SUBIDA) break;
      }
    }
  }

  /** Filas que la tienda todavía no sube (después del cursor guardado). */
  async pendientes(): Promise<number> {
    if (!esTienda()) return 0;
    const cursores = await this.leer<Record<string, Cursor | null>>('cursores_subida', {});
    let total = 0;
    for (const tabla of TABLAS_SUBIDA) {
      const q: any = await this.consultaSubida(tabla, cursores[tabla] ?? null);
      total += await this.db[q.modelo].count({ where: q.where });
    }
    return total;
  }
}
