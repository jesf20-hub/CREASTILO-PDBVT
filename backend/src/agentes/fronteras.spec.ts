import * as fs from 'fs';
import * as path from 'path';

// Fronteras de los agentes (ADR-017): ninguno autoriza, y cada uno sólo toca lo de su departamento.
const leer = (archivo: string) => fs.readFileSync(path.join(__dirname, archivo), 'utf8');

/** Lo que va dentro de cada `data: { … }`. */
function escrituras(codigo: string): string[] {
  return [...codigo.matchAll(/\bdata:\s*\{/g)].map((m) => {
    const inicio = m.index! + m[0].length;
    let i = inicio;
    for (let abiertas = 1; abiertas > 0 && i < codigo.length; i++) {
      if (codigo[i] === '{') abiertas++;
      if (codigo[i] === '}') abiertas--;
    }
    return codigo.slice(inicio, i);
  });
}
const autoriza = (codigo: string) =>
  escrituras(codigo).some((d) => /['"`]APROBADA['"`]/.test(d)) || /\bestatus\s*[:=]\s*['"`]APROBADA['"`]/.test(codigo);

describe('fronteras de los agentes (ADR-017)', () => {
  const archivos = fs.readdirSync(__dirname).filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'));

  it('el detector distingue escribir de consultar', () => {
    expect(autoriza("update({ data: { a: { b: 1 }, estatus: x ? 'APROBADA' : y } })")).toBe(true);
    expect(autoriza("const data = { estatus: 'APROBADA' }")).toBe(true);
    expect(autoriza("findMany({ where: { estatus: { in: ['APROBADA'] } } }); create({ data: { estatus: 'BORRADOR' } })")).toBe(false);
  });

  it('revisa a los tres agentes', () => {
    expect(archivos).toEqual(expect.arrayContaining(['agente-almacen.ts', 'agente-compras.ts', 'agente-finanzas.ts']));
  });

  it.each(archivos)('%s no autoriza compras', (archivo) => {
    expect(autoriza(leer(archivo))).toBe(false);
  });

  it('Almacén no ve bancos ni cuentas por pagar, y Finanzas no ve existencias', () => {
    expect(leer('agente-almacen.ts')).not.toMatch(/cuentaBancaria|cuentaPagar/i);
    expect(leer('agente-finanzas.ts')).not.toMatch(/inventario/i);
  });
});
