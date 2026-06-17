import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Generando datos financieros realistas...\n');

  // ===== PERIODOS CONTABLES (ultimos 6 meses) =====
  const periodos = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const mes = d.getMonth() + 1;
    const anio = d.getFullYear();
    const periodo = await prisma.periodoContable.upsert({
      where: { ejercicio_mes: { ejercicio: anio, mes } },
      update: {},
      create: {
        ejercicio: anio, mes,
        nombre: `${mes.toString().padStart(2, '0')}/${anio}`,
        fechaInicio: new Date(anio, mes - 1, 1),
        fechaFin: new Date(anio, mes, 0, 23, 59, 59),
        estatus: 'ABIERTO',
      },
    });
    periodos.push(periodo);
    console.log(`  Periodo: ${periodo.nombre} (ID: ${periodo.id})`);
  }

  // Cuentas necesarias
  const cuentas = await prisma.cuentaContable.findMany({ where: { esDetalle: true } });
  const findCuenta = (codigo: string) => cuentas.find((c) => c.codigo === codigo);

  // ===== POLIZAS DE INGRESOS MENSUALES =====
  console.log('\nGenerando ingresos mensuales...');
  const ingresosMensuales = [85000, 92000, 78000, 105000, 98000, 115000];
  
  for (let i = 0; i < periodos.length; i++) {
    const p = periodos[i];
    const ventaCuenta = findCuenta('411-001');
    const efectivoCuenta = findCuenta('111-001');
    const ivaTrasladado = findCuenta('213-001');

    if (!ventaCuenta || !efectivoCuenta || !ivaTrasladado) continue;

    const ventaBruta = ingresosMensuales[i];
    const iva = Math.round(ventaBruta * 0.16 * 100) / 100;
    const total = ventaBruta + iva;

    await prisma.poliza.create({
      data: {
        folio: `VT-${p.ejercicio}${String(p.mes).padStart(2,'0')}-001`,
        fecha: new Date(p.ejercicio, p.mes - 1, 15),
        concepto: `Ventas del mes de ${p.nombre}`,
        tipoPolizaId: 4,
        periodoId: p.id,
        usuarioId: 1,
        estatus: 'APLICADA',
        totalDebe: total,
        totalHaber: total,
        movimientos: {
          create: [
            { cuentaId: efectivoCuenta.id, descripcion: `Ventas ${p.nombre}`, debe: total, haber: 0 },
            { cuentaId: ventaCuenta.id, descripcion: `Ingreso por ventas ${p.nombre}`, debe: 0, haber: ventaBruta },
            { cuentaId: ivaTrasladado.id, descripcion: `IVA trasladado ${p.nombre}`, debe: 0, haber: iva },
          ],
        },
      },
    });
    console.log(`  ${p.nombre}: $${ventaBruta.toLocaleString()} + IVA $${iva}`);
  }

  // ===== POLIZAS DE COSTO DE VENTAS =====
  console.log('\nGenerando costos de ventas...');
  const costosMensuales = [55000, 60000, 50000, 68000, 63000, 72000];

  for (let i = 0; i < periodos.length; i++) {
    const p = periodos[i];
    const costoCuenta = findCuenta('511-001');
    const inventarioCuenta = findCuenta('113-001');
    if (!costoCuenta || !inventarioCuenta) continue;

    const costo = costosMensuales[i];
    await prisma.poliza.create({
      data: {
        folio: `CM-${p.ejercicio}${String(p.mes).padStart(2,'0')}-001`,
        fecha: new Date(p.ejercicio, p.mes - 1, 25),
        concepto: `Costo de ventas ${p.nombre}`,
        tipoPolizaId: 5,
        periodoId: p.id,
        usuarioId: 1,
        estatus: 'APLICADA',
        totalDebe: costo,
        totalHaber: costo,
        movimientos: {
          create: [
            { cuentaId: costoCuenta.id, descripcion: `Costo de mercancia vendida ${p.nombre}`, debe: costo, haber: 0 },
            { cuentaId: inventarioCuenta.id, descripcion: `Salida de inventario ${p.nombre}`, debe: 0, haber: costo },
          ],
        },
      },
    });
    console.log(`  ${p.nombre}: Costo $${costo.toLocaleString()}`);
  }

  // ===== GASTOS FIJOS MENSUALES =====
  console.log('\nGenerando gastos operativos...');
  const gastos = [
    { cuenta: '611-001', concepto: 'Sueldos personal ventas', monto: 8000 },
    { cuenta: '611-002', concepto: 'Comisiones vendedores', monto: 2500 },
    { cuenta: '611-003', concepto: 'Publicidad y marketing', monto: 1500 },
    { cuenta: '621-001', concepto: 'Sueldos administrativos', monto: 6000 },
    { cuenta: '621-002', concepto: 'Renta del local', monto: 3000 },
    { cuenta: '621-003', concepto: 'Servicios (Luz, Agua, Internet)', monto: 1200 },
    { cuenta: '621-004', concepto: 'Papeleria y consumibles', monto: 400 },
    { cuenta: '621-005', concepto: 'Mantenimiento equipo', monto: 600 },
    { cuenta: '631-001', concepto: 'Comisiones bancarias', monto: 300 },
  ];

  for (let i = 0; i < periodos.length; i++) {
    const p = periodos[i];
    const bancoCuenta = findCuenta('111-002');
    if (!bancoCuenta) continue;

    let totalDebe = 0;
    const movimientos = [];

    for (const g of gastos) {
      const cuenta = findCuenta(g.cuenta);
      if (!cuenta) continue;
      const monto = g.monto + Math.floor(Math.random() * 500);
      const redondeado = Math.round(monto * 100) / 100;
      totalDebe += redondeado;
      movimientos.push({ cuentaId: cuenta.id, descripcion: `${g.concepto} ${p.nombre}`, debe: redondeado, haber: 0 });
    }
    movimientos.push({ cuentaId: bancoCuenta.id, descripcion: `Pago gastos ${p.nombre}`, debe: 0, haber: totalDebe });

    await prisma.poliza.create({
      data: {
        folio: `EG-${p.ejercicio}${String(p.mes).padStart(2,'0')}-001`,
        fecha: new Date(p.ejercicio, p.mes - 1, 28),
        concepto: `Gastos operativos ${p.nombre}`,
        tipoPolizaId: 3,
        periodoId: p.id,
        usuarioId: 1,
        estatus: 'APLICADA',
        totalDebe,
        totalHaber: totalDebe,
        movimientos: { create: movimientos },
      },
    });
    console.log(`  ${p.nombre}: Gastos $${totalDebe.toLocaleString()}`);
  }

  // ===== ACTIVOS (Compra de equipo) =====
  console.log('\nGenerando activos fijos...');
  const activos = [
    { concepto: 'Vitrina refrigerada', cuenta: '111-002', monto: 35000, fecha: '2026-03-10' },
    { concepto: 'Computadoras punto de venta', cuenta: '111-002', monto: 24000, fecha: '2026-05-15' },
  ];

  for (const act of activos) {
    const fecha = new Date(act.fecha);
    const mes = fecha.getMonth() + 1;
    const anio = fecha.getFullYear();
    const periodo = periodos.find((p) => p.mes === mes && p.ejercicio === anio);
    if (!periodo) continue;

    const equipoCuenta = await prisma.cuentaContable.findFirst({ where: { codigo: { startsWith: '1' }, nombre: { contains: 'equipo', mode: 'insensitive' } } });
    const bancoCuenta = findCuenta(act.cuenta);
    if (!bancoCuenta) continue;

    // Si no hay cuenta de equipo, usar inventario
    const activoCuenta = equipoCuenta || findCuenta('113-001');
    if (!activoCuenta) continue;

    await prisma.poliza.create({
      data: {
        folio: `DI-${anio}${String(mes).padStart(2,'0')}-001`,
        fecha,
        concepto: `Compra: ${act.concepto}`,
        tipoPolizaId: 1,
        periodoId: periodo.id,
        usuarioId: 1,
        estatus: 'APLICADA',
        totalDebe: act.monto,
        totalHaber: act.monto,
        movimientos: {
          create: [
            { cuentaId: activoCuenta.id, descripcion: `Adquisicion: ${act.concepto}`, debe: act.monto, haber: 0 },
            { cuentaId: bancoCuenta.id, descripcion: `Pago: ${act.concepto}`, debe: 0, haber: act.monto },
          ],
        },
      },
    });
    console.log(`  ${act.fecha}: ${act.concepto} $${act.monto.toLocaleString()}`);
  }

  // ===== PROVEEDORES (Cuentas por pagar) =====
  console.log('\nGenerando cuentas por pagar...');
  const proveedorCuenta = findCuenta('211-001');
  const inventarioCuenta = findCuenta('113-001');
  const ivaAcreditable = findCuenta('114-001');
  
  if (proveedorCuenta && inventarioCuenta && ivaAcreditable) {
    const comprasProveedor = [
      { concepto: 'Compra mercancia Refrescos del Sur', monto: 18000, fecha: '2026-06-05' },
      { concepto: 'Compra mercancia Distribuidora Lácteos', monto: 12000, fecha: '2026-05-20' },
      { concepto: 'Compra mercancia Abarrotera Nacional', monto: 22000, fecha: '2026-04-15' },
    ];

    for (const compra of comprasProveedor) {
      const fecha = new Date(compra.fecha);
      const mes = fecha.getMonth() + 1;
      const anio = fecha.getFullYear();
      const periodo = periodos.find((p) => p.mes === mes && p.ejercicio === anio);
      if (!periodo) continue;

      const iva = Math.round(compra.monto * 0.16 * 100) / 100;
      const total = compra.monto + iva;

      await prisma.poliza.create({
        data: {
          folio: `CM-${anio}${String(mes).padStart(2,'0')}-002`,
          fecha,
          concepto: compra.concepto,
          tipoPolizaId: 5,
          periodoId: periodo.id,
          usuarioId: 1,
          estatus: 'APLICADA',
          totalDebe: total,
          totalHaber: total,
          movimientos: {
            create: [
              { cuentaId: inventarioCuenta.id, descripcion: compra.concepto, debe: compra.monto, haber: 0 },
              { cuentaId: ivaAcreditable.id, descripcion: `IVA acreditable`, debe: iva, haber: 0 },
              { cuentaId: proveedorCuenta.id, descripcion: `Por pagar: ${compra.concepto}`, debe: 0, haber: total },
            ],
          },
        },
      });
      console.log(`  ${compra.fecha}: ${compra.concepto} $${compra.monto.toLocaleString()} + IVA`);
    }
  }

  // ===== CAPITAL INICIAL =====
  console.log('\nGenerando capital social...');
  const capitalCuenta = findCuenta('311-001');
  const cajaCuenta = findCuenta('111-001');
  
  if (capitalCuenta && cajaCuenta) {
    await prisma.poliza.create({
      data: {
        folio: `DI-2026-01-001`,
        fecha: new Date('2026-01-02'),
        concepto: 'Aportacion inicial de capital social',
        tipoPolizaId: 1,
        periodoId: periodos[0].id,
        usuarioId: 1,
        estatus: 'APLICADA',
        totalDebe: 200000,
        totalHaber: 200000,
        movimientos: {
          create: [
            { cuentaId: cajaCuenta.id, descripcion: 'Aportacion capital inicial', debe: 200000, haber: 0 },
            { cuentaId: capitalCuenta.id, descripcion: 'Capital social suscrito', debe: 0, haber: 200000 },
          ],
        },
      },
    });
    console.log('  Capital inicial: $200,000');
  }

  // ===== CERRAR PERIODOS ANTERIORES =====
  console.log('\nCerrando periodos anteriores...');
  for (const p of periodos) {
    if (p.mes < now.getMonth() + 1 || p.ejercicio < now.getFullYear()) {
      await prisma.periodoContable.update({ where: { id: p.id }, data: { estatus: 'CERRADO' } });
      console.log(`  ${p.nombre}: CERRADO`);
    }
  }

  console.log('\nDatos financieros generados exitosamente!');
  console.log('Resumen ultimo mes:');
  const ultimoMes = periodos[periodos.length - 1];
  const polizas = await prisma.poliza.count({ where: { periodoId: ultimoMes.id } });
  console.log(`  ${ultimoMes.nombre}: ${polizas} polizas registradas`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
