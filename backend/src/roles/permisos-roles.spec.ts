import * as fs from 'fs';
import * as path from 'path';
import { nombresDePermisos } from '../../prisma/catalogo-permisos';
import { PERMISOS_ROL, sembrarPermisosRoles } from '../../prisma/permisos-roles';

// Los roles ALMACENISTA, GERENTE y CONTADOR del seed no tenían ningún permiso, y el menú
// pedía permisos que no existen (inventory.movements, accounts-receivable.read…): aunque
// se los dieran en Roles, no veían esas pantallas.

/** Permisos que aparecen entre comillas en los controladores y en el menú lateral. */
function permisosEnCodigo(): { controladores: Set<string>; menu: string[] } {
  const controladores = new Set<string>();
  const leer = (dir: string) => {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const ruta = path.join(dir, f.name);
      if (f.isDirectory()) leer(ruta);
      else if (f.name.endsWith('.controller.ts')) {
        for (const m of fs.readFileSync(ruta, 'utf8').matchAll(/@Permissions\(([^)]*)\)/g)) {
          for (const p of m[1].matchAll(/'([^']+)'/g)) controladores.add(p[1]);
        }
      }
    }
  };
  leer(path.join(__dirname, '..'));
  const sidebar = fs.readFileSync(path.join(__dirname, '../../../frontend/src/components/layout/Sidebar.tsx'), 'utf8');
  const menu = [...sidebar.matchAll(/permiso: '([^']+)'/g)].map((m) => m[1]);
  return { controladores, menu };
}

/** Pantallas del menú cuyo módulo no tiene permiso propio: sólo las ve ADMIN. */
const SOLO_ADMIN = ['crm.read', 'ecommerce.read', 'presupuestos.read', 'carta-porte.read'];

describe('catálogo de permisos', () => {
  const sembrados = new Set(nombresDePermisos());
  const { menu } = permisosEnCodigo();

  // Que los controladores sólo pidan permisos sembrados lo revisa common/permissions-consistency.spec.ts.
  it('el menú sólo pide permisos que existen (salvo los módulos que sólo ve ADMIN)', () => {
    expect([...new Set(menu)].filter((p) => !sembrados.has(p) && !SOLO_ADMIN.includes(p))).toEqual([]);
  });
});

describe('permisos de arranque de cada rol', () => {
  const sembrados = new Set(nombresDePermisos());
  const { controladores, menu } = permisosEnCodigo();
  const usados = new Set([...controladores, ...menu]);

  it.each(Object.keys(PERMISOS_ROL))('%s sólo tiene permisos que existen y que algo revisa', (rol) => {
    const lista = PERMISOS_ROL[rol];
    expect(lista.filter((p) => !sembrados.has(p))).toEqual([]);
    expect(lista.filter((p) => !usados.has(p))).toEqual([]);
    expect(new Set(lista).size).toBe(lista.length);
  });

  const nadieMasQueAdmin = ['users.create', 'users.update', 'users.delete', 'roles.create', 'roles.update', 'configuracion.update', 'backup.restore', 'tenant.update'];

  it.each([
    ['ALMACENISTA',
      ['inventory.read', 'inventory.adjust', 'inventory.transfer', 'mermas.create', 'transformaciones.create', 'purchases.read', 'purchases.receive', 'warehouses.read'],
      ['sales.create', 'sales.cancel', 'dashboard.read', 'accounts_payable.read', 'purchases.approve', 'products.update', 'autorizaciones.approve']],
    ['GERENTE',
      ['dashboard.read', 'sales.create', 'sales.cancel', 'autorizaciones.approve', 'purchases.approve', 'purchases.receive', 'inventory.adjust', 'precios.update', 'reports.read'],
      ['contable.update', 'nomina.update', 'bancos.update', 'accounts_payable.payment', 'products.delete']],
    ['CONTADOR',
      ['contable.read', 'contable.create', 'contable.update', 'bancos.update', 'nomina.update', 'accounts_receivable.read', 'accounts_payable.read', 'accounts_payable.payment', 'reports.read', 'audit.read'],
      ['sales.create', 'sales.cancel', 'inventory.adjust', 'purchases.approve', 'autorizaciones.approve', 'contable.delete']],
  ])('%s', (rol, tiene, noTiene) => {
    expect(PERMISOS_ROL[rol]).toEqual(expect.arrayContaining(tiene));
    for (const p of [...noTiene, ...nadieMasQueAdmin]) expect(PERMISOS_ROL[rol]).not.toContain(p);
  });

  it('el vendedor conserva su lista', () => {
    expect(PERMISOS_ROL.VENDEDOR).toEqual(expect.arrayContaining(['sales.create', 'cortes.close', 'clients.create']));
  });
});

describe('sembrarPermisosRoles', () => {
  let prisma: any;
  const permisosDe = (nombres: string[]) => nombres.map((nombre) => ({ id: nombresDePermisos().indexOf(nombre) + 1, nombre }));

  beforeEach(() => {
    const ids: Record<string, number> = { VENDEDOR: 2, ALMACENISTA: 3, GERENTE: 4, CONTADOR: 5 };
    prisma = {
      rol: { findUnique: jest.fn(async ({ where }: any) => ({ id: ids[where.nombre], _count: { permisos: where.nombre === 'GERENTE' ? 4 : 0 } })) },
      permiso: { findMany: jest.fn(async ({ where }: any) => permisosDe(where.nombre.in)) },
      rolesPermisos: { createMany: jest.fn(async ({ data }: any) => ({ count: data.length })) },
    };
  });

  it('a cada rol sin permisos le da los suyos; al que ya tiene no lo toca', async () => {
    const r = await sembrarPermisosRoles(prisma);

    expect(r.GERENTE).toEqual({ asignados: 0, faltan: [] });
    expect(r.ALMACENISTA.asignados).toBe(PERMISOS_ROL.ALMACENISTA.length);
    expect(r.CONTADOR.asignados).toBe(PERMISOS_ROL.CONTADOR.length);
    expect(r.VENDEDOR.asignados).toBe(PERMISOS_ROL.VENDEDOR.length);
    const roles = prisma.rolesPermisos.createMany.mock.calls.map((c: any) => c[0].data[0].rolId);
    expect(roles.sort()).toEqual([2, 3, 5]);
    expect(prisma.rolesPermisos.createMany.mock.calls[0][0].skipDuplicates).toBe(true);
  });

  it('si el rol no existe, sigue con los demás', async () => {
    prisma.rol.findUnique.mockImplementation(async ({ where }: any) => (where.nombre === 'CONTADOR' ? null : { id: 9, _count: { permisos: 0 } }));
    const r = await sembrarPermisosRoles(prisma);
    expect(r.CONTADOR).toEqual({ asignados: 0, faltan: [] });
    expect(r.ALMACENISTA.asignados).toBe(PERMISOS_ROL.ALMACENISTA.length);
  });
});
