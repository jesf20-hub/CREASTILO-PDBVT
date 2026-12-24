import { PrismaClient } from '@prisma/client';

/**
 * Permisos de arranque del rol VENDEDOR: vender en la caja y en pedidos, cobrar, abrir y
 * cerrar su corte, cotizar, devolver y atender clientes. No cancela ventas ni autoriza
 * (eso pide el PIN de un supervisor) y no ve el tablero (utilidad, cuentas por pagar),
 * reportes, finanzas ni configuración.
 * Antes el rol no tenía ningún permiso y el usuario no podía hacer nada.
 */
export const PERMISOS_VENDEDOR = [
  'sales.read', 'sales.create',
  'cortes.read', 'cortes.create', 'cortes.close',
  'clients.read', 'clients.create',
  'products.read', 'inventory.read', 'precios.read',
  'cotizaciones.read', 'cotizaciones.create',
  'devoluciones.read',
  'visitas.read', 'visitas.create',
];

/**
 * Da esos permisos al rol VENDEDOR si todavía no tiene ninguno. Si ya tiene, no lo toca:
 * pudieron ajustarlo en Roles. Se puede correr las veces que haga falta.
 */
export async function sembrarPermisosVendedor(prisma: Pick<PrismaClient, 'rol' | 'permiso' | 'rolesPermisos'>) {
  const rol = await prisma.rol.findUnique({ where: { nombre: 'VENDEDOR' }, select: { id: true, _count: { select: { permisos: true } } } });
  if (!rol || rol._count.permisos > 0) return { asignados: 0, faltan: [] as string[] };
  const permisos = await prisma.permiso.findMany({ where: { nombre: { in: PERMISOS_VENDEDOR } }, select: { id: true, nombre: true } });
  const hay = new Set(permisos.map((p) => p.nombre));
  const { count } = await prisma.rolesPermisos.createMany({
    data: permisos.map((p) => ({ rolId: rol.id, permisoId: p.id })),
    skipDuplicates: true,
  });
  return { asignados: count, faltan: PERMISOS_VENDEDOR.filter((n) => !hay.has(n)) };
}

if (require.main === module) {
  const prisma = new PrismaClient();
  sembrarPermisosVendedor(prisma)
    .then((r) => {
      console.log(r.asignados ? `Rol VENDEDOR: ${r.asignados} permisos asignados` : 'Rol VENDEDOR: ya tenía permisos o no existe; no se tocó');
      if (r.faltan.length) console.log(`No existen en la base (corre el seed completo): ${r.faltan.join(', ')}`);
    })
    .catch((e) => { console.error(e); process.exit(1); })
    .finally(() => prisma.$disconnect());
}
