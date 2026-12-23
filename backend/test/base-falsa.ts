/**
 * Base en memoria para las pruebas de los agentes (ADR-017). Respeta los `where`, para que
 * un filtro equivocado haga fallar la prueba. Las relaciones van anidadas en cada fila.
 */
const valor = (x: any) => (x instanceof Date ? x.getTime() : x ?? null);

function cumple(fila: any, where: any = {}): boolean {
  return Object.entries(where).every(([campo, cond]: [string, any]) => {
    if (cond === undefined) return true;
    if (campo === 'OR') return cond.some((w: any) => cumple(fila, w));
    const v = valor(fila?.[campo]);
    if (cond === null || typeof cond !== 'object' || cond instanceof Date) return v === valor(cond);
    return Object.entries(cond).every(([op, x]: [string, any]) => {
      switch (op) {
        case 'in': return x.includes(v);
        case 'notIn': return !x.includes(v);
        case 'not': return v !== valor(x);
        case 'gt': return v > valor(x);
        case 'gte': return v >= valor(x);
        case 'lt': return v < valor(x);
        case 'lte': return v <= valor(x);
        case 'startsWith': return String(v).startsWith(x);
        case 'none': return !(v ?? []).some((hija: any) => cumple(hija, x));
        default: return cumple(fila?.[campo], { [op]: x });
      }
    });
  });
}

/** Escribe `data` en la fila, con los `increment` y `decrement` de Prisma. */
function escribir(fila: any, data: any) {
  for (const [campo, x] of Object.entries<any>(data)) {
    if (x?.increment !== undefined) fila[campo] += x.increment;
    else if (x?.decrement !== undefined) fila[campo] -= x.decrement;
    else if (x !== undefined) fila[campo] = x;
  }
}

function tabla(filas: any[], porOmision: any = {}) {
  let id = Math.max(0, ...filas.map((f) => f.id ?? 0));
  const buscar = async ({ where, orderBy }: any = {}) => {
    const halladas = filas.filter((f) => cumple(f, where));
    const [campo, sentido] = Object.entries(orderBy ?? {})[0] ?? [];
    if (campo) halladas.sort((a, b) => (valor(a[campo]) - valor(b[campo])) * (sentido === 'desc' ? -1 : 1));
    return halladas;
  };
  const primera = async (q: any) => {
    const [fila] = await buscar(q);
    return fila ? { ...fila } : null;
  };
  const sumar = (grupo: any[], campos: any) =>
    Object.fromEntries(Object.keys(campos).map((k) => [k, grupo.length ? grupo.reduce((s, f) => s + Number(f[k]), 0) : null]));
  const maximos = (grupo: any[], campos: any) =>
    Object.fromEntries(Object.keys(campos).map((k) => [k, Math.max(...grupo.map((f) => f[k]))]));
  return {
    filas,
    // Copias, como Prisma: una escritura posterior no cambia lo ya leído
    findMany: jest.fn(async (q: any) => (await buscar(q)).slice(0, q?.take).map((f) => ({ ...f }))),
    count: jest.fn(async (q: any) => (await buscar(q)).length),
    findUnique: jest.fn(primera),
    findFirst: jest.fn(primera),
    create: jest.fn(async ({ data }: any) => {
      const fila = { id: ++id, ...porOmision, ...data };
      filas.push(fila);
      return fila;
    }),
    updateMany: jest.fn(async ({ where, data }: any) => {
      const halladas = await buscar({ where });
      halladas.forEach((f) => escribir(f, data));
      return { count: halladas.length };
    }),
    update: jest.fn(async ({ where, data }: any) => {
      const [fila] = await buscar({ where });
      escribir(fila, data);
      return { ...fila };
    }),
    aggregate: jest.fn(async ({ where, _sum }: any) => ({ _sum: sumar(await buscar({ where }), _sum) })),
    groupBy: jest.fn(async ({ by, where, _sum, _max }: any) => {
      const grupos = new Map<string, any[]>();
      for (const f of await buscar({ where })) {
        const llave = by.map((k: string) => f[k]).join('|');
        grupos.set(llave, [...(grupos.get(llave) ?? []), f]);
      }
      return [...grupos.values()].map((g) => ({
        ...Object.fromEntries(by.map((k: string) => [k, g[0][k]])),
        ...(_sum ? { _sum: sumar(g, _sum) } : {}),
        ...(_max ? { _max: maximos(g, _max) } : {}),
      }));
    }),
  };
}

const TABLAS = [
  'inventario', 'solicitudCompra', 'solicitudCompraDetalle', 'ordenCompra', 'ordenCompraDetalle', 'cuentaBancaria', 'movimientoBancario', 'cuentaPagar',
  'almacen', 'sucursalSync', 'agenteDepartamento', 'agenteConexion', 'agenteFlujo', 'agenteTarea', 'agenteBitacora',
  'tenantSucursal',
] as const;
const POR_OMISION: Partial<Record<(typeof TABLAS)[number], any>> = {
  agenteFlujo: { estatus: 'EN_CURSO' },
  agenteTarea: { estatus: 'PENDIENTE', intentos: 0 },
};

/** Conserva los `get` de una fila, que apuntan a otra tabla. */
const copia = (f: any) => Object.defineProperties({}, Object.getOwnPropertyDescriptors(f));

export type BaseFalsa = Record<(typeof TABLAS)[number], ReturnType<typeof tabla>> & {
  $executeRaw: jest.Mock;
  $transaction: jest.Mock;
};

export function baseFalsa(datos: Partial<Record<(typeof TABLAS)[number], any[]>> = {}): BaseFalsa {
  const tablas = Object.fromEntries(TABLAS.map((t) => [t, tabla(datos[t] ?? [], POR_OMISION[t])]));
  const db: any = { ...tablas, $executeRaw: jest.fn().mockResolvedValue(1) };
  // Si la transacción falla, todas las tablas regresan a como estaban
  db.$transaction = jest.fn(async (hacer: (tx: any) => Promise<unknown>) => {
    const antes = TABLAS.map((t) => db[t].filas.map(copia));
    try {
      return await hacer(db);
    } catch (e) {
      TABLAS.forEach((t, i) => db[t].filas.splice(0, Infinity, ...antes[i]));
      throw e;
    }
  });
  return db;
}

/** Hace que Ollama "conteste" `respuesta`, sin red. El CerebroService que valida es el real. */
export function responderIA(respuesta: unknown): jest.SpyInstance {
  process.env.AGENTES_IA = 'ollama';
  const contenido = typeof respuesta === 'string' ? respuesta : JSON.stringify(respuesta);
  return jest.spyOn(global, 'fetch').mockImplementation(async () =>
    new Response(JSON.stringify({ message: { content: contenido }, done_reason: 'stop' }), { status: 200 }));
}

/** Claude rechaza un esquema si a un objeto le falta additionalProperties: false o algún required. */
export function objetosAbiertos(esquema: any, ruta = 'raíz'): string[] {
  if (!esquema || typeof esquema !== 'object') return [];
  const malos: string[] = [];
  if (esquema.type === 'object') {
    const campos = Object.keys(esquema.properties ?? {});
    if (esquema.additionalProperties !== false || campos.some((k) => !esquema.required?.includes(k))) malos.push(ruta);
    for (const k of campos) malos.push(...objetosAbiertos(esquema.properties[k], `${ruta}.${k}`));
  }
  return malos.concat(objetosAbiertos(esquema.items, `${ruta}[]`));
}
