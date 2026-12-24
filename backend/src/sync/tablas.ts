import { Prisma } from '@prisma/client';

/**
 * Qué viaja en la sincronización tienda ↔ principal (Fase 4, ADR-014).
 *
 * BAJADA (principal → tienda): catálogos. El principal es el dueño; la tienda guarda
 * cada fila con el mismo id (upsert por id). El orden importa por las llaves foráneas.
 */
export interface TablaBajada {
  nombre: string;
  /** Delegado de Prisma (prisma[modelo]). */
  modelo: string;
  /** Con updatedAt se manda sólo lo cambiado; sin él, la tabla completa cada vez. */
  porFecha: boolean;
  /** La tienda borra lo que ya no existe en el principal (tablas de relación). */
  espejo?: boolean;
  /** No salen del principal. */
  omitir?: string[];
  /** Llegan al crear, pero no pisan lo que la tienda ya tiene. */
  soloAlCrear?: string[];
  /** Llave foránea que puede apuntar a una fila que llega después: se pone al final. */
  diferidos?: { campo: string; modelo: string }[];
  /** Campos Json: un null se guarda como Prisma.DbNull. */
  json?: string[];
}

export const TABLAS_BAJADA: TablaBajada[] = [
  { nombre: 'tenants', modelo: 'tenant', porFecha: false, json: ['config'] },
  { nombre: 'sucursales', modelo: 'sucursal', porFecha: true },
  { nombre: 'almacenes', modelo: 'almacen', porFecha: true, diferidos: [{ campo: 'responsableId', modelo: 'usuario' }] },
  { nombre: 'cajas', modelo: 'caja', porFecha: false },
  { nombre: 'unidades', modelo: 'unidadMedida', porFecha: false },
  { nombre: 'categorias', modelo: 'categoria', porFecha: true, diferidos: [{ campo: 'categoriaPadreId', modelo: 'categoria' }] },
  { nombre: 'marcas', modelo: 'marca', porFecha: false },
  { nombre: 'proveedores', modelo: 'proveedor', porFecha: true },
  { nombre: 'permisos', modelo: 'permiso', porFecha: false },
  { nombre: 'roles', modelo: 'rol', porFecha: false },
  { nombre: 'rolesPermisos', modelo: 'rolesPermisos', porFecha: false, espejo: true },
  {
    nombre: 'usuarios', modelo: 'usuario', porFecha: true,
    // Lo de la sesión en la tienda (intentos, bloqueo, último acceso) es local.
    omitir: ['resetToken', 'resetTokenExpires'],
    soloAlCrear: ['intentosFallidos', 'bloqueadoHasta', 'ultimoAcceso'],
  },
  { nombre: 'usuariosRoles', modelo: 'usuariosRoles', porFecha: false, espejo: true },
  { nombre: 'productos', modelo: 'producto', porFecha: true },
  { nombre: 'productoComponentes', modelo: 'productoComponente', porFecha: false, espejo: true },
  { nombre: 'listasPrecio', modelo: 'listaPrecio', porFecha: true },
  { nombre: 'listaPrecioItems', modelo: 'listaPrecioItem', porFecha: true, espejo: true },
  {
    nombre: 'clientes', modelo: 'cliente', porFecha: true,
    // El saldo de la tienda lo mueven sus ventas a crédito; el principal no lo pisa.
    soloAlCrear: ['saldoActual', 'saldoVencido'],
  },
  { nombre: 'motivos', modelo: 'motivo', porFecha: true },
  { nombre: 'metodosPago', modelo: 'metodoPago', porFecha: false },
];

/**
 * SUBIDA (tienda → principal): lo que la tienda crea o mueve. El principal guarda cada
 * fila con el id de la tienda, que cae en el rango de esa sucursal (ver modo.ts).
 */
export const TABLAS_SUBIDA = ['clientes', 'lotes', 'ventas', 'cuentasCobrar', 'movimientos', 'mermas', 'inventario', 'cortes'] as const;
export type TablaSubida = (typeof TABLAS_SUBIDA)[number];

/** Filas por tabla en cada viaje. */
export const LOTE_BAJADA = 1000;
export const LOTE_SUBIDA = 200;
/** Al empezar cada ciclo se repasan los últimos 2 minutos: una transacción larga pudo
 * guardar una fila con fecha anterior al cursor. Repetir una fila no hace daño. */
export const TRASLAPE_MS = 120_000;
/** Lo mismo para los movimientos, que avanzan por id. */
export const TRASLAPE_IDS = 200;

export interface Cursor {
  t: string | null;
  id: number;
}

/** Filtro "después del cursor" ordenando por (updatedAt, id). */
export function despuesDe(c: Cursor | undefined | null): Record<string, unknown> {
  if (!c || !c.t) return c && c.id ? { id: { gt: c.id } } : {};
  const t = new Date(c.t);
  return { OR: [{ updatedAt: { gt: t } }, { updatedAt: t, id: { gt: c.id } }] };
}

/** Cursor de arranque de un ciclo: el guardado, un poco hacia atrás. */
export function conTraslape(c: Cursor | undefined | null): Cursor | null {
  if (!c) return null;
  if (!c.t) return { t: null, id: Math.max(0, c.id - TRASLAPE_IDS) };
  return { t: new Date(new Date(c.t).getTime() - TRASLAPE_MS).toISOString(), id: 0 };
}

export function cursorDe(fila: { id: number; updatedAt?: Date | string | null }): Cursor {
  const t = fila.updatedAt ? new Date(fila.updatedAt).toISOString() : null;
  return { t, id: fila.id };
}

export function sinCampos<T extends Record<string, any>>(fila: T, campos: string[] = []): T {
  if (!campos.length) return fila;
  const copia: Record<string, any> = { ...fila };
  for (const c of campos) delete copia[c];
  return copia as T;
}

/** Los Json nulos se mandan a Prisma como DbNull. */
export function conJson(fila: Record<string, any>, campos: string[] = []): Record<string, any> {
  if (!campos.length) return fila;
  const copia = { ...fila };
  for (const c of campos) if (copia[c] === null) copia[c] = Prisma.DbNull;
  return copia;
}

/**
 * Datos para el upsert de una fila de bajada en la tienda: `create` lleva todo (los
 * diferidos en null); `update` no toca el id, ni lo que es sólo al crear, ni los diferidos.
 */
export function datosBajada(t: TablaBajada, fila: Record<string, any>) {
  const diferidos = (t.diferidos ?? []).map((d) => d.campo);
  const base = conJson(sinCampos(fila, t.omitir), t.json);
  const create: Record<string, any> = { ...base };
  for (const d of diferidos) create[d] = null;
  const update = sinCampos(base, ['id', ...(t.soloAlCrear ?? []), ...diferidos]);
  return { create, update };
}

const escalaresCache = new Map<string, Map<string, string>>();

/** Columnas (escalares y enums) de un modelo, con su tipo, según el esquema de Prisma. */
export function columnasDe(modelo: string): Map<string, string> {
  const nombre = modelo.charAt(0).toUpperCase() + modelo.slice(1);
  let cols = escalaresCache.get(nombre);
  if (!cols) {
    const m = Prisma.dmmf.datamodel.models.find((x) => x.name === nombre);
    if (!m) throw new Error(`Modelo desconocido: ${modelo}`);
    cols = new Map(m.fields.filter((f) => f.kind === 'scalar' || f.kind === 'enum').map((f) => [f.name, f.type]));
    escalaresCache.set(nombre, cols);
  }
  return cols;
}

/**
 * Deja sólo las columnas del modelo. Una fila que viene del otro servidor nunca debe
 * llevar relaciones: con ellas Prisma haría escrituras anidadas (por ejemplo, cambiar
 * un usuario a través de una venta). Un objeto en una columna que no es Json se rechaza.
 */
export function soloColumnas(modelo: string, fila: unknown): Record<string, any> {
  if (!fila || typeof fila !== 'object' || Array.isArray(fila)) throw new Error(`Fila inválida en ${modelo}`);
  const cols = columnasDe(modelo);
  const limpia: Record<string, any> = {};
  for (const [k, v] of Object.entries(fila as Record<string, unknown>)) {
    const tipo = cols.get(k);
    if (!tipo) continue;
    if (v !== null && typeof v === 'object' && tipo !== 'Json') throw new Error(`Valor inválido en ${modelo}.${k}`);
    limpia[k] = v;
  }
  if (!Number.isInteger(limpia.id) && cols.has('id')) throw new Error(`Fila sin id en ${modelo}`);
  return limpia;
}
