import { PrismaClient } from '@prisma/client';

type Db = Pick<PrismaClient, 'rol' | 'permiso' | 'rolesPermisos'>;

/**
 * Permisos de arranque de los roles del seed. Cada lista usa sólo permisos que algún
 * controlador o el menú revisa (una prueba lo cuida). ADMIN tiene todos.
 */
export const PERMISOS_ROL: Record<string, string[]> = {
  /**
   * Vende en la caja y en pedidos, cobra, abre y cierra su corte, cotiza, devuelve y atiende
   * clientes. No cancela ventas ni autoriza (eso pide el PIN de un supervisor) y no ve el
   * tablero (utilidad, cuentas por pagar), reportes, finanzas ni configuración.
   */
  VENDEDOR: [
    'sales.read', 'sales.create',
    'cortes.read', 'cortes.create', 'cortes.close',
    'clients.read', 'clients.create',
    'products.read', 'inventory.read', 'precios.read',
    'cotizaciones.read', 'cotizaciones.create',
    'devoluciones.read',
    'visitas.read', 'visitas.create',
  ],
  /**
   * Recibe compras, ajusta, traspasa, da de baja en merma y transforma. Ve las órdenes, los
   * proveedores y las rutas para preparar la carga. No vende, no aprueba compras, no cambia
   * el catálogo ni los precios (Resurtido pide products.update) y no ve el tablero.
   */
  ALMACENISTA: [
    'products.read', 'inventory.read', 'inventory.adjust', 'inventory.transfer',
    'mermas.read', 'mermas.create',
    'transformaciones.read', 'transformaciones.create',
    'warehouses.read',
    'purchases.read', 'purchases.receive', 'providers.read',
    'rutas.read',
  ],
  /**
   * Opera la sucursal: vende y cancela, autoriza con su PIN, compra y aprueba, maneja precios,
   * inventario, reparto y clientes, y ve el tablero y los reportes. No toca usuarios, roles,
   * configuración, respaldos, contabilidad, bancos ni nómina, no paga a proveedores y no borra.
   */
  GERENTE: [
    'dashboard.read', 'reports.read', 'audit.read',
    'sales.read', 'sales.create', 'sales.update', 'sales.cancel',
    'cortes.read', 'cortes.create', 'cortes.close',
    'clients.read', 'clients.create', 'clients.update',
    'accounts_receivable.read', 'accounts_receivable.payment',
    'products.read', 'products.create', 'products.update',
    'precios.read', 'precios.create', 'precios.update',
    'cotizaciones.read', 'cotizaciones.create', 'devoluciones.read',
    'inventory.read', 'inventory.adjust', 'inventory.transfer',
    'mermas.read', 'mermas.create', 'transformaciones.read', 'transformaciones.create', 'warehouses.read',
    'purchases.read', 'purchases.create', 'purchases.approve', 'purchases.receive', 'purchases.cancel',
    'providers.read', 'providers.create', 'providers.update', 'accounts_payable.read',
    'rutas.read', 'rutas.create', 'rutas.update', 'rutas.deliver', 'visitas.read', 'visitas.create',
    'autorizaciones.read', 'autorizaciones.approve', 'agentes.read',
  ],
  /**
   * Lleva la contabilidad, los bancos y la nómina, paga a proveedores y ve cuentas por cobrar,
   * reportes y auditoría. Lo demás sólo lo consulta: no vende, no cancela, no mueve inventario
   * y no borra pólizas.
   */
  CONTADOR: [
    'dashboard.read', 'reports.read', 'audit.read',
    'contable.read', 'contable.create', 'contable.update',
    'bancos.read', 'bancos.create', 'bancos.update',
    'nomina.read', 'nomina.create', 'nomina.update',
    'accounts_receivable.read', 'accounts_payable.read', 'accounts_payable.payment',
    'sales.read', 'purchases.read', 'providers.read', 'clients.read', 'products.read', 'cortes.read',
    'cfdi.read',
  ],
};

export type ResultadoRol = { asignados: number; faltan: string[] };

/**
 * Da su lista a un rol si todavía no tiene ningún permiso. Si ya tiene, no lo toca: pudieron
 * ajustarlo en Roles. Se puede correr las veces que haga falta.
 */
export async function sembrarPermisosRol(prisma: Db, nombre: string, lista: string[]): Promise<ResultadoRol> {
  const rol = await prisma.rol.findUnique({ where: { nombre }, select: { id: true, _count: { select: { permisos: true } } } });
  if (!rol || rol._count.permisos > 0) return { asignados: 0, faltan: [] };
  const permisos = await prisma.permiso.findMany({ where: { nombre: { in: lista } }, select: { id: true, nombre: true } });
  const hay = new Set(permisos.map((p) => p.nombre));
  const { count } = await prisma.rolesPermisos.createMany({
    data: permisos.map((p) => ({ rolId: rol.id, permisoId: p.id })),
    skipDuplicates: true,
  });
  return { asignados: count, faltan: lista.filter((n) => !hay.has(n)) };
}

/** Aplica sembrarPermisosRol a cada rol de PERMISOS_ROL. */
export async function sembrarPermisosRoles(prisma: Db): Promise<Record<string, ResultadoRol>> {
  const r: Record<string, ResultadoRol> = {};
  for (const [nombre, lista] of Object.entries(PERMISOS_ROL)) r[nombre] = await sembrarPermisosRol(prisma, nombre, lista);
  return r;
}

if (require.main === module) {
  const prisma = new PrismaClient();
  sembrarPermisosRoles(prisma)
    .then((r) => {
      for (const [nombre, x] of Object.entries(r)) {
        console.log(x.asignados ? `Rol ${nombre}: ${x.asignados} permisos asignados` : `Rol ${nombre}: ya tenía permisos o no existe; no se tocó`);
        if (x.faltan.length) console.log(`  No existen en la base (corre el seed completo): ${x.faltan.join(', ')}`);
      }
    })
    .catch((e) => { console.error(e); process.exit(1); })
    .finally(() => prisma.$disconnect());
}
