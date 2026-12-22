import { PrismaClient } from '@prisma/client';

/**
 * Catálogo de motivos de merma con código fijo, como el CRM Abarrotera (Fase 5, ADR-015).
 *
 * "Se echó a perder" no se puede atacar; "1,200 kg podrido este mes" sí. Por eso cada
 * merma lleva un motivo, y cada motivo dice si la tienda la pudo evitar (manejo, dejar
 * caducar, robo) o es propia del producto (se deshidrata, se limpia, pierde peso).
 *
 * `alias` son las descripciones con que el seed anterior creó el motivo: a esas filas
 * sólo se les pone el código, para no duplicar ni cambiar el historial.
 */
export const MOTIVOS_MERMA: { codigo: string; descripcion: string; evitable: boolean; alias?: string[] }[] = [
  { codigo: 'podrido', descripcion: 'Podrido / descompuesto', evitable: true },
  { codigo: 'golpeado', descripcion: 'Golpeado / maltratado', evitable: true, alias: ['Producto dañado'] },
  { codigo: 'deshidratado', descripcion: 'Deshidratado', evitable: false },
  { codigo: 'seleccion', descripcion: 'Desperdicio de selección', evitable: false },
  { codigo: 'merma_peso', descripcion: 'Merma de peso', evitable: false },
  { codigo: 'caducado', descripcion: 'Caducado', evitable: true, alias: ['Producto caducado'] },
  { codigo: 'plaga', descripcion: 'Plaga / contaminación', evitable: true },
  { codigo: 'robo', descripcion: 'Faltante / robo', evitable: true, alias: ['Robo o faltante'] },
];

/**
 * Deja el catálogo en la base. Se puede correr las veces que haga falta:
 * - Si ya hay un motivo con ese código, no lo toca (pudieron cambiarle el nombre o "evitable").
 * - Si hay uno con la descripción o un alias pero sin código, le pone el código y el
 *   valor de "evitable" del catálogo (el seed anterior marcaba el robo como no evitable).
 * - Si no hay ninguno, lo crea.
 */
export async function sembrarMotivosMerma(prisma: Pick<PrismaClient, 'motivo'>) {
  let creados = 0, ligados = 0;
  for (const m of MOTIVOS_MERMA) {
    if (await prisma.motivo.findFirst({ where: { tipo: 'MERMA', codigo: m.codigo } })) continue;
    const previo = await prisma.motivo.findFirst({
      where: { tipo: 'MERMA', codigo: null, descripcion: { in: [m.descripcion, ...(m.alias ?? [])] } },
      orderBy: { id: 'asc' },
    });
    if (previo) {
      await prisma.motivo.update({ where: { id: previo.id }, data: { codigo: m.codigo, evitable: m.evitable } });
      ligados++;
    } else {
      await prisma.motivo.create({ data: { tipo: 'MERMA', codigo: m.codigo, descripcion: m.descripcion, evitable: m.evitable } });
      creados++;
    }
  }
  return { creados, ligados };
}

if (require.main === module) {
  const prisma = new PrismaClient();
  sembrarMotivosMerma(prisma)
    .then((r) => console.log(`Motivos de merma: ${r.creados} creados, ${r.ligados} ligados a su código`))
    .catch((e) => { console.error(e); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
