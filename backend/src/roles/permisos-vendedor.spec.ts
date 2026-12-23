import * as fs from 'fs';
import * as path from 'path';
import { PERMISOS_VENDEDOR, sembrarPermisosVendedor } from '../../prisma/permisos-vendedor';

// El rol VENDEDOR del seed no tenía ningún permiso: el usuario entraba y no podía vender.
describe('permisos del rol VENDEDOR', () => {
  const permisos = PERMISOS_VENDEDOR.map((nombre, i) => ({ id: i + 1, nombre }));
  let prisma: any;

  beforeEach(() => {
    prisma = {
      rol: { findUnique: jest.fn().mockResolvedValue({ id: 7, _count: { permisos: 0 } }) },
      permiso: { findMany: jest.fn().mockResolvedValue(permisos) },
      rolesPermisos: { createMany: jest.fn().mockResolvedValue({ count: permisos.length }) },
    };
  });

  it('le da los permisos de la caja si el rol no tiene ninguno', async () => {
    const r = await sembrarPermisosVendedor(prisma);

    expect(prisma.permiso.findMany).toHaveBeenCalledWith({ where: { nombre: { in: PERMISOS_VENDEDOR } }, select: { id: true, nombre: true } });
    expect(prisma.rolesPermisos.createMany).toHaveBeenCalledWith({
      data: permisos.map((p) => ({ rolId: 7, permisoId: p.id })),
      skipDuplicates: true,
    });
    expect(r).toEqual({ asignados: permisos.length, faltan: [] });
  });

  it('no toca un rol que ya tiene permisos (los pudieron ajustar a mano)', async () => {
    prisma.rol.findUnique.mockResolvedValue({ id: 7, _count: { permisos: 3 } });

    const r = await sembrarPermisosVendedor(prisma);

    expect(prisma.rolesPermisos.createMany).not.toHaveBeenCalled();
    expect(r).toEqual({ asignados: 0, faltan: [] });
  });

  it('avisa qué permisos no existen en la base', async () => {
    prisma.permiso.findMany.mockResolvedValue(permisos.slice(1));

    const r = await sembrarPermisosVendedor(prisma);

    expect(r.faltan).toEqual([PERMISOS_VENDEDOR[0]]);
  });

  it('vende, cobra, cierra su corte y atiende clientes, pero no cancela ni ve finanzas', () => {
    expect(PERMISOS_VENDEDOR).toEqual(expect.arrayContaining(['sales.create', 'sales.read', 'cortes.create', 'cortes.close', 'clients.read', 'products.read']));
    for (const prohibido of ['dashboard.read', 'sales.cancel', 'autorizaciones.approve', 'accounts_payable.read', 'reports.read', 'users.read', 'configuracion.update']) {
      expect(PERMISOS_VENDEDOR).not.toContain(prohibido);
    }
  });

  it('cada permiso se usa en algún controlador o en el menú (sin errores de dedo)', () => {
    const usados = new Set<string>();
    const leer = (dir: string) => {
      for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
        const ruta = path.join(dir, f.name);
        if (f.isDirectory()) leer(ruta);
        else if (/\.(controller\.ts|tsx)$/.test(f.name)) {
          for (const m of fs.readFileSync(ruta, 'utf8').matchAll(/'([a-z_-]+\.[a-z]+)'/g)) usados.add(m[1]);
        }
      }
    };
    leer(path.join(__dirname, '..'));
    leer(path.join(__dirname, '../../../frontend/src/components/layout'));
    expect(PERMISOS_VENDEDOR.filter((p) => !usados.has(p))).toEqual([]);
  });
});
