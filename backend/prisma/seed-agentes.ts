import { PrismaClient } from '@prisma/client';

// La imagen de producción no lleva src/: aquí no se importa nada de ahí (ni tipos).
type Clave = 'VENTAS' | 'ALMACEN' | 'COMPRAS' | 'FINANZAS' | 'DIRECCION';

/**
 * El grafo de los agentes por departamento (ADR-017): nodos, conexiones y el usuario de
 * sistema a cuyo nombre escribe cada agente.
 */
const NODOS: { clave: Clave; nombre: string; usuario?: string; parametros?: Record<string, number> }[] = [
  { clave: 'VENTAS', nombre: 'Ventas' },
  { clave: 'ALMACEN', nombre: 'Almacén', usuario: 'agente-almacen', parametros: { diasEspera: 7, maximoProductos: 50 } },
  { clave: 'COMPRAS', nombre: 'Compras', usuario: 'agente-compras' },
  { clave: 'FINANZAS', nombre: 'Finanzas', usuario: 'agente-finanzas', parametros: { reservaMinima: 0, diasVencimiento: 30 } },
  { clave: 'DIRECCION', nombre: 'Dirección' },
];

const CONEXIONES: [Clave, Clave][] = [
  ['ALMACEN', 'COMPRAS'],
  ['COMPRAS', 'FINANZAS'],
  ['FINANZAS', 'DIRECCION'],
];

/**
 * El mismo criterio que src/sync/modo.ts. PrismaClient carga el .env al crearse, así que hay que
 * preguntar después.
 */
export function esTienda(): boolean {
  return (process.env.ERP_MODO || '').trim().toUpperCase() === 'TIENDA';
}

class ErrorTienda extends Error {}

/**
 * Sólo en el servidor principal: sus usuarios de sistema bajan a las tiendas en la sincronización,
 * y si la tienda creara los suyos, el mismo nombre con otro id la detendría.
 *
 * Se puede correr las veces que haga falta: los agentes nacen en pausa, y al volver a sembrar
 * no se toca `activo`, `parametros` ni una conexión que alguien haya apagado.
 */
export async function sembrarAgentes(prisma: PrismaClient) {
  if (esTienda()) {
    throw new ErrorTienda('Este es el servidor de una tienda (ERP_MODO=TIENDA): la semilla de los agentes sólo se corre en el servidor principal. No se cambió nada.');
  }
  for (const n of NODOS) {
    let usuarioId: number | null = null;
    if (n.usuario) {
      // Sin roles, inactivo y con un hash que ninguna contraseña cumple: nunca inicia sesión.
      const u = await prisma.usuario.upsert({
        where: { username: n.usuario },
        update: {},
        create: {
          username: n.usuario,
          email: `${n.usuario}@sistema.local`,
          passwordHash: '!',
          nombre: 'Agente',
          apellidos: n.nombre,
          estatus: 'INACTIVO',
          esSistema: true,
        },
      });
      usuarioId = u.id;
    }
    const fijo = { nombre: n.nombre, tieneAgente: !!n.usuario, usuarioId };
    await prisma.agenteDepartamento.upsert({
      where: { clave: n.clave },
      update: fijo,
      create: { clave: n.clave, ...fijo, activo: false, parametros: n.parametros ?? {} },
    });
  }
  for (const [origen, destino] of CONEXIONES) {
    await prisma.agenteConexion.upsert({
      where: { origen_destino: { origen, destino } },
      update: {},
      create: { origen, destino },
    });
  }
  return { departamentos: NODOS.length, conexiones: CONEXIONES.length };
}

/** Para una base que ya existe, sin volver a correr todo el seed: también crea los permisos. */
async function sembrarConPermisos(prisma: PrismaClient) {
  const r = await sembrarAgentes(prisma);
  const admin = await prisma.rol.findUnique({ where: { nombre: 'ADMIN' } });
  for (const accion of ['read', 'update']) {
    const nombre = `agentes.${accion}`;
    const permiso = await prisma.permiso.upsert({
      where: { nombre },
      update: {},
      create: { nombre, recurso: 'agentes', accion },
    });
    if (admin) {
      await prisma.rolesPermisos.upsert({
        where: { rolId_permisoId: { rolId: admin.id, permisoId: permiso.id } },
        update: {},
        create: { rolId: admin.id, permisoId: permiso.id },
      });
    }
  }
  if (!admin) console.warn('No existe el rol ADMIN: los permisos quedaron sin asignar (corre el seed).');
  return r;
}

if (require.main === module) {
  const prisma = new PrismaClient();
  sembrarConPermisos(prisma)
    .then((r) => console.log(`Agentes: ${r.departamentos} departamentos, ${r.conexiones} conexiones`))
    .catch((e) => { console.error(e instanceof ErrorTienda ? e.message : e); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
