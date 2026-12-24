import { PrismaClient } from '@prisma/client';
import { PERMISOS_ROL, sembrarPermisosRol } from './permisos-roles';

/**
 * Permisos de arranque del rol VENDEDOR (la lista vive en permisos-roles.ts).
 * Antes el rol no tenía ningún permiso y el usuario no podía hacer nada.
 * Se conserva este archivo porque las notas de la v3.4 piden correrlo.
 */
export const PERMISOS_VENDEDOR = PERMISOS_ROL.VENDEDOR;

/** Da esos permisos al rol VENDEDOR si todavía no tiene ninguno. Si ya tiene, no lo toca. */
export function sembrarPermisosVendedor(prisma: Pick<PrismaClient, 'rol' | 'permiso' | 'rolesPermisos'>) {
  return sembrarPermisosRol(prisma, 'VENDEDOR', PERMISOS_VENDEDOR);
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
