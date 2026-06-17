import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Poblando datos de prueba...\n');

  const sucursal = await prisma.sucursal.findFirst({ where: { codigo: 'MATRIZ' } });
  if (!sucursal) { console.error('Ejecuta primero prisma db seed'); return; }
  const almacen = await prisma.almacen.findFirst({ where: { sucursalId: sucursal.id, codigo: 'PRINCIPAL' } });
  if (!almacen) { console.error('No hay almacén'); return; }

  const findM = async (nombre: string) => prisma.marca.findFirst({ where: { nombre } });
  const findC = async (codigo: string) => prisma.categoria.findFirst({ where: { codigo } });
  const findU = async (codigo: string) => prisma.unidadMedida.findFirst({ where: { codigo } });
  const pza = await findU('PZA'), kg = await findU('KG'), lt = await findU('LT');

  interface P { ci: string; cb: string; dc: string; mi: any; ci2: any; ui: any; pc: number; pm: number; pmy: number; pd: number; s: number; smin: number; smax: number; }
  const products: P[] = [
    { ci: 'COC-001', cb: '7501055300015', dc: 'Coca-Cola 2L', mi: (await findM('Coca-Cola FEMSA'))!.id, ci2: (await findC('BEB'))!.id, ui: lt!.id, pc: 20, pm: 29, pmy: 26, pd: 24, s: 120, smin: 20, smax: 300 },
    { ci: 'COC-002', cb: '7501055300107', dc: 'Coca-Cola 600ml', mi: (await findM('Coca-Cola FEMSA'))!.id, ci2: (await findC('BEB'))!.id, ui: pza!.id, pc: 12, pm: 17, pmy: 15, pd: 14, s: 200, smin: 30, smax: 500 },
    { ci: 'BIM-001', cb: '7501001000118', dc: 'Pan Bimbo Blanco 680g', mi: (await findM('Grupo Bimbo'))!.id, ci2: (await findC('PAN'))!.id, ui: pza!.id, pc: 38, pm: 52, pmy: 47, pd: 44, s: 45, smin: 10, smax: 100 },
    { ci: 'LAL-001', cb: '7501076400013', dc: 'Leche Lala Entera 1L', mi: (await findM('Lala'))!.id, ci2: (await findC('LAC'))!.id, ui: lt!.id, pc: 18, pm: 25, pmy: 22, pd: 20, s: 80, smin: 15, smax: 200 },
    { ci: 'NES-001', cb: '7501044002109', dc: 'Nescafe Tradicion 200g', mi: (await findM('Nestlé'))!.id, ci2: (await findC('BEB'))!.id, ui: pza!.id, pc: 65, pm: 89, pmy: 80, pd: 75, s: 35, smin: 8, smax: 80 },
    { ci: 'MAS-001', cb: '7501006000103', dc: 'Maseca 1kg', mi: (await findM('Maseca'))!.id, ci2: (await findC('ABR'))!.id, ui: kg!.id, pc: 15, pm: 22, pmy: 19, pd: 17, s: 60, smin: 12, smax: 150 },
    { ci: 'SAB-001', cb: '7501011100102', dc: 'Sabritas Original 170g', mi: (await findM('Sabritas'))!.id, ci2: (await findC('BOT'))!.id, ui: pza!.id, pc: 23, pm: 33, pmy: 29, pd: 27, s: 90, smin: 15, smax: 200 },
    { ci: 'MAR-001', cb: '7501008000109', dc: 'Gansito Marinela', mi: (await findM('Marinela'))!.id, ci2: (await findC('DUL'))!.id, ui: pza!.id, pc: 10, pm: 15, pmy: 13, pd: 12, s: 150, smin: 25, smax: 400 },
    { ci: 'HER-001', cb: '7501012000105', dc: 'Frijoles Herdez 500g', mi: (await findM('Herdez'))!.id, ci2: (await findC('CON'))!.id, ui: pza!.id, pc: 22, pm: 31, pmy: 28, pd: 26, s: 40, smin: 8, smax: 100 },
    { ci: 'KG-001', cb: '7501052000109', dc: 'Arroz Generico 1kg', mi: (await findM('Genérica'))!.id, ci2: (await findC('ABR'))!.id, ui: kg!.id, pc: 14, pm: 20, pmy: 18, pd: 16, s: 100, smin: 20, smax: 250 },
    { ci: 'AZU-001', cb: '7501053000103', dc: 'Azucar Estandar 1kg', mi: (await findM('Genérica'))!.id, ci2: (await findC('ABR'))!.id, ui: kg!.id, pc: 16, pm: 23, pmy: 20, pd: 18, s: 85, smin: 15, smax: 200 },
    { ci: 'ACE-001', cb: '7501054000100', dc: 'Aceite Vegetal 1L', mi: (await findM('Genérica'))!.id, ci2: (await findC('ABR'))!.id, ui: lt!.id, pc: 28, pm: 39, pmy: 35, pd: 32, s: 55, smin: 10, smax: 120 },
    { ci: 'JAB-001', cb: '7501055000106', dc: 'Jabon Zote 200g', mi: (await findM('Genérica'))!.id, ci2: (await findC('LIM'))!.id, ui: pza!.id, pc: 12, pm: 18, pmy: 16, pd: 14, s: 110, smin: 20, smax: 300 },
    { ci: 'GEL-001', cb: '7501056000109', dc: 'Gel Antibacterial 60ml', mi: (await findM('Genérica'))!.id, ci2: (await findC('LIM'))!.id, ui: pza!.id, pc: 15, pm: 22, pmy: 19, pd: 17, s: 3, smin: 10, smax: 100 },
  ];

  let prodC = 0;
  for (const p of products) {
    const existing = await prisma.producto.findFirst({ where: { codigoInterno: p.ci } });
    if (existing) continue;
    const prod = await prisma.producto.create({
      data: {
        codigoInterno: p.ci, codigoBarras: p.cb, descripcionCorta: p.dc,
        descripcionLarga: p.dc, marcaId: p.mi, categoriaId: p.ci2, unidadMedidaId: p.ui,
        precioCompra: p.pc, precioMenudeo: p.pm, precioMayoreo: p.pmy, precioDistribuidor: p.pd,
        iva: 16, ieps: 0, aplicaLote: false, aplicaCaducidad: false, estatus: 'ACTIVO',
      },
    });
    await prisma.inventario.create({
      data: {
        productoId: prod.id, almacenId: almacen.id,
        existenciaActual: p.s, existenciaComprometida: 0,
        existenciaMinima: p.smin, existenciaMaxima: p.smax, puntoReorden: p.smin + 5,
        ultimoCosto: p.pc, costoPromedio: p.pc,
      },
    });
    prodC++;
  }
  console.log(`  Productos: ${prodC} nuevos`);

  // ========== CLIENTES (con INSERT RAW para evitar problemas de encoding) ==========
  const clientes: [string, string, string, string, number, number][] = [
    ['CLI-001', 'XAXX010101000', 'Cliente General', 'Publico General', 0, 0],
    ['CLI-002', 'COM940101HDF', 'Comercializadora Azteca', 'Comercial Azteca', 30, 50000],
    ['CLI-003', 'ABR880101HDF', 'Abarrotes La Esquina', 'La Esquina', 15, 20000],
    ['CLI-004', 'MIN990101KJG', 'MiniSuper El Ranchito', 'MiniSuper Ranchito', 15, 15000],
    ['CLI-005', 'DIS880102ABC', 'Distribuidora del Centro', 'Distribuidora Centro', 45, 80000],
  ];
  let cliC = 0;
  for (const c of clientes) {
    const existing = await prisma.cliente.findFirst({ where: { codigo: c[0] } });
    if (existing) continue;
    await prisma.cliente.create({
      data: {
        codigo: c[0], rfc: c[1], razonSocial: c[2],
        nombreComercial: c[3], diasCredito: c[4], limiteCredito: c[5],
      },
    });
    cliC++;
  }
  console.log(`  Clientes: ${cliC} nuevos`);

  // ========== PROVEEDORES ==========
  const proveedores: [string, string, string, string, number, number][] = [
    ['PROV-001', 'COC850101HDF', 'Coca-Cola FEMSA', 'Coca-Cola', 30, 100000],
    ['PROV-002', 'BIM860201HDF', 'Grupo Bimbo', 'Bimbo', 30, 80000],
    ['PROV-003', 'NES870301HDF', 'Nestle Mexico', 'Nestle', 45, 120000],
    ['PROV-004', 'LAL880401HDF', 'Grupo Lala', 'Lala', 15, 60000],
    ['PROV-005', 'GEN010101HDF', 'Distribuidora Generica', 'Genericos Mayorista', 15, 40000],
  ];
  let provC = 0;
  for (const p of proveedores) {
    const existing = await prisma.proveedor.findFirst({ where: { codigo: p[0] } });
    if (existing) continue;
    await prisma.proveedor.create({
      data: {
        codigo: p[0], rfc: p[1], razonSocial: p[2],
        nombreComercial: p[3], diasCredito: p[4], limiteCredito: p[5],
      },
    });
    provC++;
  }
  console.log(`  Proveedores: ${provC} nuevos`);

  console.log('\nPoblacion completada exitosamente!');
}

main()
  .catch((e) => { console.error('Error:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());
