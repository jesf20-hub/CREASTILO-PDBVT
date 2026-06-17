import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Sembrando modulo contable...');

  // ===== CATALOGO DE CUENTAS (basado en catalogo SAT Mexico) =====
  const cuentas = [
    // ACTIVO - 1
    { codigo: '100', nombre: 'ACTIVO', tipo: 'ACTIVO', naturaleza: 'DEUDORA', nivel: 1, esDetalle: false },
    { codigo: '110', nombre: 'ACTIVO CIRCULANTE', tipo: 'ACTIVO', naturaleza: 'DEUDORA', nivel: 2, esDetalle: false, padre: '100' },
    { codigo: '111', nombre: 'EFECTIVO Y EQUIVALENTES', tipo: 'ACTIVO', naturaleza: 'DEUDORA', nivel: 3, esDetalle: false, padre: '110' },
    { codigo: '111-001', nombre: 'Caja General', tipo: 'ACTIVO', naturaleza: 'DEUDORA', nivel: 4, esDetalle: true, padre: '111' },
    { codigo: '111-002', nombre: 'Bancos', tipo: 'ACTIVO', naturaleza: 'DEUDORA', nivel: 4, esDetalle: true, padre: '111' },
    { codigo: '112', nombre: 'CUENTAS POR COBRAR', tipo: 'ACTIVO', naturaleza: 'DEUDORA', nivel: 3, esDetalle: false, padre: '110' },
    { codigo: '112-001', nombre: 'Clientes', tipo: 'ACTIVO', naturaleza: 'DEUDORA', nivel: 4, esDetalle: true, padre: '112' },
    { codigo: '112-002', nombre: 'Documentos por Cobrar', tipo: 'ACTIVO', naturaleza: 'DEUDORA', nivel: 4, esDetalle: true, padre: '112' },
    { codigo: '113', nombre: 'INVENTARIOS', tipo: 'ACTIVO', naturaleza: 'DEUDORA', nivel: 3, esDetalle: false, padre: '110' },
    { codigo: '113-001', nombre: 'Almacen', tipo: 'ACTIVO', naturaleza: 'DEUDORA', nivel: 4, esDetalle: true, padre: '113' },
    { codigo: '114', nombre: 'IMPUESTOS A FAVOR', tipo: 'ACTIVO', naturaleza: 'DEUDORA', nivel: 3, esDetalle: false, padre: '110' },
    { codigo: '114-001', nombre: 'IVA Acreditable', tipo: 'ACTIVO', naturaleza: 'DEUDORA', nivel: 4, esDetalle: true, padre: '114' },
    { codigo: '114-002', nombre: 'IVA Por Acreditar', tipo: 'ACTIVO', naturaleza: 'DEUDORA', nivel: 4, esDetalle: true, padre: '114' },

    // PASIVO - 2
    { codigo: '200', nombre: 'PASIVO', tipo: 'PASIVO', naturaleza: 'ACREEDORA', nivel: 1, esDetalle: false },
    { codigo: '210', nombre: 'PASIVO A CORTO PLAZO', tipo: 'PASIVO', naturaleza: 'ACREEDORA', nivel: 2, esDetalle: false, padre: '200' },
    { codigo: '211', nombre: 'PROVEEDORES', tipo: 'PASIVO', naturaleza: 'ACREEDORA', nivel: 3, esDetalle: false, padre: '210' },
    { codigo: '211-001', nombre: 'Proveedores Nacionales', tipo: 'PASIVO', naturaleza: 'ACREEDORA', nivel: 4, esDetalle: true, padre: '211' },
    { codigo: '212', nombre: 'CUENTAS POR PAGAR', tipo: 'PASIVO', naturaleza: 'ACREEDORA', nivel: 3, esDetalle: false, padre: '210' },
    { codigo: '212-001', nombre: 'Acreedores Diversos', tipo: 'PASIVO', naturaleza: 'ACREEDORA', nivel: 4, esDetalle: true, padre: '212' },
    { codigo: '213', nombre: 'IMPUESTOS POR PAGAR', tipo: 'PASIVO', naturaleza: 'ACREEDORA', nivel: 3, esDetalle: false, padre: '210' },
    { codigo: '213-001', nombre: 'IVA Trasladado', tipo: 'PASIVO', naturaleza: 'ACREEDORA', nivel: 4, esDetalle: true, padre: '213' },
    { codigo: '213-002', nombre: 'IVA Por Trasladar', tipo: 'PASIVO', naturaleza: 'ACREEDORA', nivel: 4, esDetalle: true, padre: '213' },
    { codigo: '213-003', nombre: 'ISR Por Pagar', tipo: 'PASIVO', naturaleza: 'ACREEDORA', nivel: 4, esDetalle: true, padre: '213' },

    // CAPITAL - 3
    { codigo: '300', nombre: 'CAPITAL CONTABLE', tipo: 'CAPITAL', naturaleza: 'ACREEDORA', nivel: 1, esDetalle: false },
    { codigo: '310', nombre: 'CAPITAL SOCIAL', tipo: 'CAPITAL', naturaleza: 'ACREEDORA', nivel: 2, esDetalle: false, padre: '300' },
    { codigo: '311-001', nombre: 'Capital Social', tipo: 'CAPITAL', naturaleza: 'ACREEDORA', nivel: 3, esDetalle: true, padre: '310' },
    { codigo: '320', nombre: 'UTILIDADES RETENIDAS', tipo: 'CAPITAL', naturaleza: 'ACREEDORA', nivel: 2, esDetalle: false, padre: '300' },
    { codigo: '321-001', nombre: 'Utilidades Acumuladas', tipo: 'CAPITAL', naturaleza: 'ACREEDORA', nivel: 3, esDetalle: true, padre: '320' },
    { codigo: '322-001', nombre: 'Utilidad del Ejercicio', tipo: 'CAPITAL', naturaleza: 'ACREEDORA', nivel: 3, esDetalle: true, padre: '320' },

    // INGRESOS - 4
    { codigo: '400', nombre: 'INGRESOS', tipo: 'INGRESO', naturaleza: 'ACREEDORA', nivel: 1, esDetalle: false },
    { codigo: '410', nombre: 'VENTAS', tipo: 'INGRESO', naturaleza: 'ACREEDORA', nivel: 2, esDetalle: false, padre: '400' },
    { codigo: '411-001', nombre: 'Ventas Nacionales', tipo: 'INGRESO', naturaleza: 'ACREEDORA', nivel: 3, esDetalle: true, padre: '410' },
    { codigo: '411-002', nombre: 'Devoluciones Sobre Ventas', tipo: 'INGRESO', naturaleza: 'DEUDORA', nivel: 3, esDetalle: true, padre: '410' },
    { codigo: '411-003', nombre: 'Descuentos Sobre Ventas', tipo: 'INGRESO', naturaleza: 'DEUDORA', nivel: 3, esDetalle: true, padre: '410' },
    { codigo: '420', nombre: 'OTROS INGRESOS', tipo: 'INGRESO', naturaleza: 'ACREEDORA', nivel: 2, esDetalle: false, padre: '400' },
    { codigo: '421-001', nombre: 'Productos Financieros', tipo: 'INGRESO', naturaleza: 'ACREEDORA', nivel: 3, esDetalle: true, padre: '420' },

    // COSTO - 5
    { codigo: '500', nombre: 'COSTO DE VENTAS', tipo: 'COSTO', naturaleza: 'DEUDORA', nivel: 1, esDetalle: false },
    { codigo: '511-001', nombre: 'Costo de Ventas', tipo: 'COSTO', naturaleza: 'DEUDORA', nivel: 2, esDetalle: true, padre: '500' },

    // GASTOS - 6
    { codigo: '600', nombre: 'GASTOS DE OPERACION', tipo: 'GASTO', naturaleza: 'DEUDORA', nivel: 1, esDetalle: false },
    { codigo: '610', nombre: 'GASTOS DE VENTA', tipo: 'GASTO', naturaleza: 'DEUDORA', nivel: 2, esDetalle: false, padre: '600' },
    { codigo: '611-001', nombre: 'Sueldos Personal de Ventas', tipo: 'GASTO', naturaleza: 'DEUDORA', nivel: 3, esDetalle: true, padre: '610' },
    { codigo: '611-002', nombre: 'Comisiones Vendedores', tipo: 'GASTO', naturaleza: 'DEUDORA', nivel: 3, esDetalle: true, padre: '610' },
    { codigo: '611-003', nombre: 'Publicidad y Marketing', tipo: 'GASTO', naturaleza: 'DEUDORA', nivel: 3, esDetalle: true, padre: '610' },
    { codigo: '620', nombre: 'GASTOS DE ADMINISTRACION', tipo: 'GASTO', naturaleza: 'DEUDORA', nivel: 2, esDetalle: false, padre: '600' },
    { codigo: '621-001', nombre: 'Sueldos Personal Administrativo', tipo: 'GASTO', naturaleza: 'DEUDORA', nivel: 3, esDetalle: true, padre: '620' },
    { codigo: '621-002', nombre: 'Renta Local', tipo: 'GASTO', naturaleza: 'DEUDORA', nivel: 3, esDetalle: true, padre: '620' },
    { codigo: '621-003', nombre: 'Servicios (Luz, Agua, Internet)', tipo: 'GASTO', naturaleza: 'DEUDORA', nivel: 3, esDetalle: true, padre: '620' },
    { codigo: '621-004', nombre: 'Papeleria y Consumibles', tipo: 'GASTO', naturaleza: 'DEUDORA', nivel: 3, esDetalle: true, padre: '620' },
    { codigo: '621-005', nombre: 'Mantenimiento Equipo', tipo: 'GASTO', naturaleza: 'DEUDORA', nivel: 3, esDetalle: true, padre: '620' },
    { codigo: '630', nombre: 'GASTOS FINANCIEROS', tipo: 'GASTO', naturaleza: 'DEUDORA', nivel: 2, esDetalle: false, padre: '600' },
    { codigo: '631-001', nombre: 'Comisiones Bancarias', tipo: 'GASTO', naturaleza: 'DEUDORA', nivel: 3, esDetalle: true, padre: '630' },
  ];

  const cuentaMap: Record<string, number> = {};

  for (const c of cuentas) {
    const { padre, ...data } = c;
    let cuentaPadreId: number | null = null;
    if (padre) cuentaPadreId = cuentaMap[padre];

    const cuenta = await prisma.cuentaContable.upsert({
      where: { codigo: c.codigo },
      update: { nombre: c.nombre, tipo: c.tipo as any, naturaleza: c.naturaleza as any, cuentaPadreId },
      create: { ...data, cuentaPadreId, tipo: c.tipo as any, naturaleza: c.naturaleza as any },
    });
    cuentaMap[c.codigo] = cuenta.id;
  }
  console.log(`  Cuentas contables: ${cuentas.length}`);

  // ===== TIPOS DE POLIZA =====
  const tiposPoliza = [
    { codigo: 'DI', nombre: 'Diario', prefijo: 'DI' },
    { codigo: 'IN', nombre: 'Ingresos', prefijo: 'IN' },
    { codigo: 'EG', nombre: 'Egresos', prefijo: 'EG' },
    { codigo: 'VT', nombre: 'Ventas', prefijo: 'VT' },
    { codigo: 'CM', nombre: 'Compras', prefijo: 'CM' },
    { codigo: 'AJ', nombre: 'Ajuste', prefijo: 'AJ' },
  ];

  for (const t of tiposPoliza) {
    await prisma.tipoPoliza.upsert({
      where: { codigo: t.codigo },
      update: t,
      create: t,
    });
  }
  console.log(`  Tipos de poliza: ${tiposPoliza.length}`);

  // ===== PERIODO ACTUAL =====
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;

  await prisma.periodoContable.upsert({
    where: { ejercicio_mes: { ejercicio: year, mes: month } },
    update: {},
    create: {
      ejercicio: year,
      mes: month,
      nombre: `${month.toString().padStart(2, '0')}/${year}`,
      fechaInicio: new Date(year, month - 1, 1),
      fechaFin: new Date(year, month, 0),
      estatus: 'ABIERTO',
    },
  });
  console.log(`  Periodo actual: ${month.toString().padStart(2, '0')}/${year}`);

  console.log('Modulo contable sembrado exitosamente!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
