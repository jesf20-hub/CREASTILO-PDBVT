import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { regresarALote, sacarDeLote } from './lotes-sql';

describe('movimientos de lote con SQL directo (ADR-016)', () => {
  const tx = (): any => ({ $executeRawUnsafe: jest.fn() });

  it('al sacar, el lote DISPONIBLE que se vacía queda AGOTADO', async () => {
    const t = tx();
    await sacarDeLote(t, 7, 3);
    const [sql, ...args] = t.$executeRawUnsafe.mock.calls[0];
    expect(args).toEqual([3, 7]);
    expect(sql).toContain('"cantidad_actual" = "cantidad_actual" - $1');
    expect(sql).toMatch(/WHEN "estatus" = 'DISPONIBLE' AND "cantidad_actual" - \$1 <= 0\.00001 THEN 'AGOTADO'/);
  });

  it('al regresar, el lote AGOTADO vuelve a DISPONIBLE', async () => {
    const t = tx();
    await regresarALote(t, 7, 3);
    const [sql, ...args] = t.$executeRawUnsafe.mock.calls[0];
    expect(args).toEqual([3, 7]);
    expect(sql).toContain('"cantidad_actual" = "cantidad_actual" + $1');
    expect(sql).toMatch(/WHEN "estatus" = 'AGOTADO' THEN 'DISPONIBLE'/);
  });

  // La tienda sube lotes y existencias por updated_at, y el SQL directo no lo mueve solo.
  it('todo UPDATE directo de lotes o existencias del backend mueve updated_at en UTC', () => {
    const raiz = join(__dirname, '..', '..');
    const archivos = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? archivos(join(dir, d.name)) : d.name.endsWith('.ts') && !d.name.endsWith('.spec.ts') ? [join(dir, d.name)] : []);
    let vistos = 0;
    const malos: string[] = [];
    for (const f of archivos(raiz)) {
      for (const [sql] of readFileSync(f, 'utf8').matchAll(/`UPDATE "(?:inventario|producto_lotes)"[^`]*`/g)) {
        vistos++;
        if (!sql.includes('"updated_at" = ${AHORA_UTC}')) malos.push(`${f}: ${sql}`);
      }
    }
    expect(vistos).toBeGreaterThan(5);
    expect(malos).toEqual([]);
  });
});
