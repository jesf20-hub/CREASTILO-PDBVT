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
        default: return cumple(fila?.[campo], { [op]: x });
      }
    });
  });
}

function tabla(filas: any[]) {
  let id = Math.max(0, ...filas.map((f) => f.id ?? 0));
  const buscar = async ({ where, orderBy }: any = {}) => {
    const halladas = filas.filter((f) => cumple(f, where));
    const [campo, sentido] = Object.entries(orderBy ?? {})[0] ?? [];
    if (campo) halladas.sort((a, b) => (valor(a[campo]) - valor(b[campo])) * (sentido === 'desc' ? -1 : 1));
    return halladas;
  };
  const sumar = (grupo: any[], campos: any) =>
    Object.fromEntries(Object.keys(campos).map((k) => [k, grupo.length ? grupo.reduce((s, f) => s + Number(f[k]), 0) : null]));
  return {
    filas,
    findMany: jest.fn(buscar),
    findUnique: jest.fn(async (q: any) => (await buscar(q))[0] ?? null),
    create: jest.fn(async ({ data }: any) => {
      const fila = { id: ++id, ...data };
      filas.push(fila);
      return fila;
    }),
    updateMany: jest.fn(async ({ where, data }: any) => {
      const halladas = await buscar({ where });
      halladas.forEach((f) => Object.assign(f, data));
      return { count: halladas.length };
    }),
    aggregate: jest.fn(async ({ where, _sum }: any) => ({ _sum: sumar(await buscar({ where }), _sum) })),
    groupBy: jest.fn(async ({ by, where, _sum }: any) => {
      const grupos = new Map<string, any[]>();
      for (const f of await buscar({ where })) {
        const llave = by.map((k: string) => f[k]).join('|');
        grupos.set(llave, [...(grupos.get(llave) ?? []), f]);
      }
      return [...grupos.values()].map((g) => ({
        ...Object.fromEntries(by.map((k: string) => [k, g[0][k]])),
        _sum: sumar(g, _sum),
      }));
    }),
  };
}

const TABLAS = [
  'inventario', 'solicitudCompra', 'ordenCompra', 'ordenCompraDetalle', 'cuentaBancaria', 'movimientoBancario', 'cuentaPagar',
] as const;

export type BaseFalsa = Record<(typeof TABLAS)[number], ReturnType<typeof tabla>> & { $executeRaw: jest.Mock };

export function baseFalsa(datos: Partial<Record<(typeof TABLAS)[number], any[]>> = {}): BaseFalsa {
  const tablas = Object.fromEntries(TABLAS.map((t) => [t, tabla(datos[t] ?? [])]));
  return { ...tablas, $executeRaw: jest.fn().mockResolvedValue(1) } as any;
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
