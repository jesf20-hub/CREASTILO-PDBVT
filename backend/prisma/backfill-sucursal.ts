/**
 * Backfill de `sucursalId` en registros históricos de CuentaPagar y
 * OrdenEcommerce creados antes de ADR-007/ADR-008 (cuando esas columnas no
 * existían). Idempotente: solo toca filas con sucursalId IS NULL, se puede
 * correr las veces que haga falta sin duplicar ni pisar datos ya atribuidos.
 *
 * Uso:
 *   cd backend
 *   npx ts-node prisma/backfill-sucursal.ts           # aplica los cambios
 *   npx ts-node prisma/backfill-sucursal.ts --dry-run  # solo reporta, no escribe
 *
 * No se integró al seed porque el seed corre en cada instalación nueva/CI —
 * esto es una corrección puntual para bases de datos que ya tenían datos antes
 * del cambio de schema, se corre una sola vez por ambiente.
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes('--dry-run');

async function backfillCuentaPagar() {
  const huerfanas = await prisma.cuentaPagar.findMany({
    where: { sucursalId: null },
    include: { facturaProveedor: { select: { ordenCompraId: true } } },
  });

  let porOrdenCompra = 0;
  let sinSenal = 0;

  for (const cxp of huerfanas) {
    const ordenCompraId = cxp.facturaProveedor?.ordenCompraId;
    if (!ordenCompraId) {
      sinSenal++;
      continue; // factura OCR sin OC — no hay señal confiable, se queda null a propósito
    }

    const orden = await prisma.ordenCompra.findUnique({ where: { id: ordenCompraId }, select: { sucursalId: true } });
    if (!orden) {
      sinSenal++;
      continue;
    }

    if (!DRY_RUN) {
      await prisma.cuentaPagar.update({ where: { id: cxp.id }, data: { sucursalId: orden.sucursalId } });
    }
    porOrdenCompra++;
  }

  console.log(`CuentaPagar — total sin atribuir: ${huerfanas.length}`);
  console.log(`  Atribuidas vía orden de compra: ${porOrdenCompra}${DRY_RUN ? ' (dry-run, no se escribió)' : ''}`);
  console.log(`  Sin señal confiable (quedan en null): ${sinSenal}`);
}

async function backfillOrdenEcommerce() {
  const huerfanas = await prisma.ordenEcommerce.findMany({
    where: { sucursalId: null },
    include: { venta: { select: { sucursalId: true } } },
  });

  // Fallback para las que nunca llegaron a confirmarse en una venta: el mismo
  // almacén "de la tienda" que EcommerceService.getAlmacenTienda() resolvería
  // hoy — es la mejor aproximación disponible sin otra señal en el dato.
  const almacenTienda =
    (await prisma.almacen.findFirst({ where: { activo: true, tipo: 'PRINCIPAL' }, orderBy: { id: 'asc' }, select: { sucursalId: true } })) ||
    (await prisma.almacen.findFirst({ where: { activo: true }, orderBy: { id: 'asc' }, select: { sucursalId: true } }));

  let porVenta = 0;
  let porAlmacenTienda = 0;
  let sinSenal = 0;

  for (const orden of huerfanas) {
    let sucursalId: number | null = orden.venta?.sucursalId ?? null;
    if (sucursalId) {
      porVenta++;
    } else if (almacenTienda) {
      sucursalId = almacenTienda.sucursalId;
      porAlmacenTienda++;
    } else {
      sinSenal++;
      continue;
    }

    if (!DRY_RUN) {
      await prisma.ordenEcommerce.update({ where: { id: orden.id }, data: { sucursalId } });
    }
  }

  console.log(`OrdenEcommerce — total sin atribuir: ${huerfanas.length}`);
  console.log(`  Atribuidas vía venta confirmada: ${porVenta}${DRY_RUN ? ' (dry-run, no se escribió)' : ''}`);
  console.log(`  Atribuidas al almacén de la tienda (sin venta aún): ${porAlmacenTienda}${DRY_RUN ? ' (dry-run, no se escribió)' : ''}`);
  console.log(`  Sin señal (no hay ningún almacén activo): ${sinSenal}`);
}

async function main() {
  console.log(`Backfill de sucursalId ${DRY_RUN ? '(DRY RUN — no se escribirá nada)' : ''}`);
  console.log('='.repeat(60));
  await backfillCuentaPagar();
  console.log('-'.repeat(60));
  await backfillOrdenEcommerce();
  console.log('='.repeat(60));
  console.log('Listo.');
}

main()
  .catch((err) => {
    console.error('Error en el backfill:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
