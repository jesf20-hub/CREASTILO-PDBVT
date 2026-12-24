import * as fs from 'fs';
import * as path from 'path';
import { nombresDePermisos } from '../../prisma/catalogo-permisos';

/**
 * Automatiza el chequeo que encontró 3 endpoints inalcanzables en ADR-004
 * (`purchases.cancel`, pagos de CxC/CxP) y el bug de `admin.*` vs `tenant.*` en
 * `tenant.controller.ts`: compara cada string usado en `@Permissions(...)`
 * contra los permisos que `prisma/seed.ts` realmente siembra.
 *
 * Si este test falla, significa que algún endpoint quedó protegido por un
 * permiso que nadie —ni ADMIN— podrá tener nunca, porque el seed nunca lo crea.
 * Ver docs/vault/Decisiones/ADR-004-endpoints-sin-guardia-y-huecos-medios.md
 */
describe('Consistencia de permisos: @Permissions() vs prisma/seed.ts', () => {
  const srcDir = path.join(__dirname, '..'); // backend/src

  function findControllerFiles(dir: string): string[] {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...findControllerFiles(full));
      else if (entry.name.endsWith('.controller.ts')) out.push(full);
    }
    return out;
  }

  function extractUsedPermissions(): { perm: string; file: string }[] {
    const used: { perm: string; file: string }[] = [];
    for (const file of findControllerFiles(srcDir)) {
      const content = fs.readFileSync(file, 'utf-8');
      const re = /@Permissions\(([^)]+)\)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(content))) {
        const args = m[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, ''));
        for (const a of args) {
          if (a) used.push({ perm: a, file: path.relative(srcDir, file) });
        }
      }
    }
    return used;
  }

  // Los permisos viven en prisma/catalogo-permisos.ts; el seed los toma de ahí.
  function extractSeededPermissions(): Set<string> {
    return new Set(nombresDePermisos());
  }

  it('todo permiso usado en @Permissions() existe en el seed (no hay endpoints inalcanzables)', () => {
    const used = extractUsedPermissions();
    const seeded = extractSeededPermissions();

    const huerfanos = used.filter((u) => !seeded.has(u.perm));

    if (huerfanos.length > 0) {
      const detalle = huerfanos.map((h) => `  - "${h.perm}" usado en ${h.file}`).join('\n');
      throw new Error(
        `${huerfanos.length} permiso(s) usados en @Permissions() nunca se siembran ` +
        `— el endpoint es inalcanzable para todos, incluido ADMIN:\n${detalle}\n\n` +
        `Corrige agregando el recurso a RECURSOS o el permiso suelto a PERMISOS_EXTRA en prisma/catalogo-permisos.ts.`,
      );
    }
  });

  it('el seed sí siembra al menos un permiso (guardia contra falsos positivos si el regex de arriba se rompe)', () => {
    expect(extractSeededPermissions().size).toBeGreaterThan(50);
  });
});
