import { PrismaClient } from '@prisma/client';
import { sembrarPermisosVendedor } from './permisos-vendedor';
import * as bcrypt from 'bcrypt';
import { sembrarContabilidad } from './catalogo-contable';
import { sembrarMotivosMerma } from './motivos-merma';
import { esTienda, sembrarAgentes } from './seed-agentes';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  // === Sucursal ===
  const sucursal = await prisma.sucursal.upsert({
    where: { codigo: 'MATRIZ' },
    update: {},
    create: {
      codigo: 'MATRIZ',
      nombre: 'Matriz',
      ciudad: 'Ciudad de México',
      estado: 'CDMX',
      activo: true,
    },
  });
  console.log(`  Sucursal: ${sucursal.nombre}`);

  // === Almacen ===
  const almacen = await prisma.almacen.upsert({
    where: { sucursalId_codigo: { sucursalId: sucursal.id, codigo: 'PRINCIPAL' } },
    update: {},
    create: {
      sucursalId: sucursal.id,
      codigo: 'PRINCIPAL',
      nombre: 'Almacén Principal',
      tipo: 'PRINCIPAL',
      activo: true,
    },
  });
  console.log(`  Almacen: ${almacen.nombre}`);

  // === Unidades de Medida ===
  const unidades = [
    { codigo: 'PZA', nombre: 'Pieza', abreviacion: 'pza', tipo: 'UNIDAD' },
    { codigo: 'KG', nombre: 'Kilogramo', abreviacion: 'kg', tipo: 'PESO' },
    { codigo: 'LT', nombre: 'Litro', abreviacion: 'l', tipo: 'VOLUMEN' },
    { codigo: 'CAJ', nombre: 'Caja', abreviacion: 'cja', tipo: 'UNIDAD' },
    { codigo: 'BUL', nombre: 'Bulto', abreviacion: 'bul', tipo: 'UNIDAD' },
    { codigo: 'PAQ', nombre: 'Paquete', abreviacion: 'paq', tipo: 'UNIDAD' },
    { codigo: 'MZA', nombre: 'Manojo', abreviacion: 'mzo', tipo: 'UNIDAD' },
  ];
  for (const u of unidades) {
    await prisma.unidadMedida.upsert({
      where: { codigo: u.codigo },
      update: {},
      create: u,
    });
  }
  console.log(`  Unidades: ${unidades.length}`);

  // === Categorías ===
  const cats = [
    { codigo: 'ABR', nombre: 'Abarrotes', nivel: 1 },
    { codigo: 'LAC', nombre: 'Lácteos', nivel: 1 },
    { codigo: 'BEB', nombre: 'Bebidas', nivel: 1 },
    { codigo: 'LIM', nombre: 'Limpeza', nivel: 1 },
    { codigo: 'DUL', nombre: 'Dulcería', nivel: 1 },
    { codigo: 'CON', nombre: 'Conservas', nivel: 1 },
  ];
  for (const c of cats) {
    await prisma.categoria.upsert({
      where: { codigo: c.codigo },
      update: {},
      create: c,
    });
  }
  console.log(`  Categorías: ${cats.length}`);

  // === Métodos de Pago ===
  const metodos = [
    { codigo: 'EFECTIVO', nombre: 'Efectivo', requiereReferencia: false },
    { codigo: 'TARJETA', nombre: 'Tarjeta Débito/Crédito', requiereReferencia: true },
    { codigo: 'TRANSFER', nombre: 'Transferencia Bancaria', requiereReferencia: true },
  ];
  for (const m of metodos) {
    await prisma.metodoPago.upsert({
      where: { codigo: m.codigo },
      update: {},
      create: m,
    });
  }
  console.log(`  Métodos de pago: ${metodos.length}`);

  // === Catálogos SAT (cfdi_catalogos) ===
  // El modelo CfdiCatalogo existe y CfdiService.getCatalogo() ya lo consulta, pero
  // nunca se sembraba — el endpoint GET /cfdi/catalogos/:tipo siempre devolvía [].
  // Este es un subconjunto curado de uso común, NO el catálogo oficial completo del
  // SAT (c_RegimenFiscal, c_UsoCFDI, c_FormaPago, c_ClaveUnidad tienen cientos o
  // miles de claves). Para cumplimiento fiscal completo hay que importar los
  // catálogos oficiales del SAT — ver docs/vault/Decisiones/ADR-005.
  const catalogosSat: { tipo: string; codigo: string; descripcion: string }[] = [
    // c_FormaPago (subconjunto común)
    { tipo: 'FORMA_PAGO', codigo: '01', descripcion: 'Efectivo' },
    { tipo: 'FORMA_PAGO', codigo: '02', descripcion: 'Cheque nominativo' },
    { tipo: 'FORMA_PAGO', codigo: '03', descripcion: 'Transferencia electrónica de fondos' },
    { tipo: 'FORMA_PAGO', codigo: '04', descripcion: 'Tarjeta de crédito' },
    { tipo: 'FORMA_PAGO', codigo: '28', descripcion: 'Tarjeta de débito' },
    { tipo: 'FORMA_PAGO', codigo: '99', descripcion: 'Por definir' },
    // c_MetodoPago (completo — solo son 2)
    { tipo: 'METODO_PAGO', codigo: 'PUE', descripcion: 'Pago en una sola exhibición' },
    { tipo: 'METODO_PAGO', codigo: 'PPD', descripcion: 'Pago en parcialidades o diferido' },
    // c_RegimenFiscal (subconjunto común, personas físicas y morales)
    { tipo: 'REGIMEN_FISCAL', codigo: '601', descripcion: 'General de Ley Personas Morales' },
    { tipo: 'REGIMEN_FISCAL', codigo: '603', descripcion: 'Personas Morales con Fines no Lucrativos' },
    { tipo: 'REGIMEN_FISCAL', codigo: '605', descripcion: 'Sueldos y Salarios e Ingresos Asimilados a Salarios' },
    { tipo: 'REGIMEN_FISCAL', codigo: '606', descripcion: 'Arrendamiento' },
    { tipo: 'REGIMEN_FISCAL', codigo: '608', descripcion: 'Demás ingresos' },
    { tipo: 'REGIMEN_FISCAL', codigo: '612', descripcion: 'Personas Físicas con Actividades Empresariales y Profesionales' },
    { tipo: 'REGIMEN_FISCAL', codigo: '616', descripcion: 'Sin obligaciones fiscales' },
    { tipo: 'REGIMEN_FISCAL', codigo: '621', descripcion: 'Incorporación Fiscal' },
    { tipo: 'REGIMEN_FISCAL', codigo: '626', descripcion: 'Régimen Simplificado de Confianza (RESICO)' },
    // c_UsoCFDI (subconjunto común)
    { tipo: 'USO_CFDI', codigo: 'G01', descripcion: 'Adquisición de mercancías' },
    { tipo: 'USO_CFDI', codigo: 'G02', descripcion: 'Devoluciones, descuentos o bonificaciones' },
    { tipo: 'USO_CFDI', codigo: 'G03', descripcion: 'Gastos en general' },
    { tipo: 'USO_CFDI', codigo: 'I01', descripcion: 'Construcciones' },
    { tipo: 'USO_CFDI', codigo: 'I04', descripcion: 'Equipo de computo' },
    { tipo: 'USO_CFDI', codigo: 'P01', descripcion: 'Por definir' },
    { tipo: 'USO_CFDI', codigo: 'S01', descripcion: 'Sin efectos fiscales' },
    { tipo: 'USO_CFDI', codigo: 'CP01', descripcion: 'Pagos' },
    // c_ClaveUnidad (subconjunto usado en Carta Porte e inventario de abarrotes)
    { tipo: 'CLAVE_UNIDAD', codigo: 'H87', descripcion: 'Pieza' },
    { tipo: 'CLAVE_UNIDAD', codigo: 'KGM', descripcion: 'Kilogramo' },
    { tipo: 'CLAVE_UNIDAD', codigo: 'GRM', descripcion: 'Gramo' },
    { tipo: 'CLAVE_UNIDAD', codigo: 'LTR', descripcion: 'Litro' },
    { tipo: 'CLAVE_UNIDAD', codigo: 'MTR', descripcion: 'Metro' },
    { tipo: 'CLAVE_UNIDAD', codigo: 'XBX', descripcion: 'Caja' },
    { tipo: 'CLAVE_UNIDAD', codigo: 'XPK', descripcion: 'Paquete' },
    { tipo: 'CLAVE_UNIDAD', codigo: 'XUN', descripcion: 'Unidad' },
    { tipo: 'CLAVE_UNIDAD', codigo: 'E48', descripcion: 'Unidad de servicio' },
    { tipo: 'CLAVE_UNIDAD', codigo: 'ACT', descripcion: 'Actividad' },
  ];
  for (const c of catalogosSat) {
    await prisma.cfdiCatalogo.upsert({
      where: { tipo_codigo: { tipo: c.tipo, codigo: c.codigo } },
      update: { descripcion: c.descripcion },
      create: c,
    });
  }
  console.log(`  Catálogos SAT (subconjunto): ${catalogosSat.length}`);

  // === Permisos ===
  const recursos = ['dashboard', 'sales', 'products', 'purchases', 'inventory', 'clients', 'providers',
    'accounts_receivable', 'accounts_payable', 'users', 'roles', 'reports', 'audit', 'cfdi',
    'warehouses', 'cortes', 'commissions', 'promotions', 'catalog', 'configuracion', 'cotizaciones',
    'devoluciones', 'backup', 'workflow', 'notifications', 'tenant', 'motivos',
    // Fase 2 (reparto): ADR-012
    'rutas', 'visitas', 'mermas',
    // Fase 3 (finanzas): ADR-013
    'contable', 'bancos', 'nomina',
    // Fase 4: ADR-014
    'precios', 'transformaciones'];
  const acciones = ['read', 'create', 'update', 'delete'];
  const permisosCreados: any[] = [];
  for (const recurso of recursos) {
    for (const accion of acciones) {
      const p = await prisma.permiso.upsert({
        where: { nombre: `${recurso}.${accion}` },
        update: {},
        create: { nombre: `${recurso}.${accion}`, recurso, accion },
      });
      permisosCreados.push(p);
    }
  }
  // Extra permisos
  const extraPermisos = [
    { nombre: 'sales.cancel', recurso: 'sales', accion: 'cancel' },
    { nombre: 'purchases.approve', recurso: 'purchases', accion: 'approve' },
    { nombre: 'purchases.receive', recurso: 'purchases', accion: 'receive' },
    { nombre: 'inventory.adjust', recurso: 'inventory', accion: 'adjust' },
    { nombre: 'inventory.transfer', recurso: 'inventory', accion: 'transfer' },
    // Entregar en la parada (o marcarla no entregada): el chofer, sin poder planear rutas.
    { nombre: 'rutas.deliver', recurso: 'rutas', accion: 'deliver' },
    { nombre: 'cortes.close', recurso: 'cortes', accion: 'close' },
    { nombre: 'cfdi.stamp', recurso: 'cfdi', accion: 'stamp' },
    { nombre: 'cfdi.cancel', recurso: 'cfdi', accion: 'cancel' },
    { nombre: 'reports.export', recurso: 'reports', accion: 'export' },
    { nombre: 'backup.restore', recurso: 'backup', accion: 'restore' },
    // PIN de supervisor: quien tiene approve autoriza cancelaciones, retiros, precios
    // abajo del margen y crédito excedido. Ver docs/vault/Decisiones/ADR-011-fase-1-caja-y-ventas.md
    { nombre: 'autorizaciones.read', recurso: 'autorizaciones', accion: 'read' },
    { nombre: 'autorizaciones.approve', recurso: 'autorizaciones', accion: 'approve' },
    // Estos tres ya se usaban en @Permissions() de sus controladores pero nunca se
    // habían sembrado — el endpoint era inalcanzable para todos, incluido ADMIN.
    // Ver docs/vault/Decisiones/ADR-004-endpoints-sin-guardia-y-huecos-medios.md
    { nombre: 'purchases.cancel', recurso: 'purchases', accion: 'cancel' },
    { nombre: 'accounts_payable.payment', recurso: 'accounts_payable', accion: 'payment' },
    { nombre: 'accounts_receivable.payment', recurso: 'accounts_receivable', accion: 'payment' },
    // Mapa de los agentes por departamento (ADR-017).
    { nombre: 'agentes.read', recurso: 'agentes', accion: 'read' },
    { nombre: 'agentes.update', recurso: 'agentes', accion: 'update' },
  ];
  for (const ep of extraPermisos) {
    const p = await prisma.permiso.upsert({
      where: { nombre: ep.nombre },
      update: {},
      create: ep,
    });
    permisosCreados.push(p);
  }
  console.log(`  Permisos: ${permisosCreados.length}`);

  // === Rol Admin ===
  const rolAdmin = await prisma.rol.upsert({
    where: { nombre: 'ADMIN' },
    update: {},
    create: { nombre: 'ADMIN', descripcion: 'Administrador del sistema', nivel: 100, esSistema: true },
  });
  // Asignar todos los permisos al admin
  for (const p of permisosCreados) {
    await prisma.rolesPermisos.upsert({
      where: { rolId_permisoId: { rolId: rolAdmin.id, permisoId: p.id } },
      update: {},
      create: { rolId: rolAdmin.id, permisoId: p.id },
    });
  }
  console.log(`  Rol ADMIN con ${permisosCreados.length} permisos`);

  // === Roles secundarios ===
  const rolesData = [
    { nombre: 'VENDEDOR', descripcion: 'Vendedor punto de venta', nivel: 10 },
    { nombre: 'ALMACENISTA', descripcion: 'Encargado de almacén', nivel: 20 },
    { nombre: 'GERENTE', descripcion: 'Gerente de sucursal', nivel: 50 },
    { nombre: 'CONTADOR', descripcion: 'Contador', nivel: 40 },
  ];
  for (const r of rolesData) {
    await prisma.rol.upsert({
      where: { nombre: r.nombre },
      update: {},
      create: r,
    });
  }
  console.log(`  Roles secundarios: ${rolesData.length}`);
  // El vendedor arranca con los permisos de la caja; si ya tiene, no se tocan.
  const vend = await sembrarPermisosVendedor(prisma);
  console.log(`  Rol VENDEDOR: ${vend.asignados} permisos asignados`);

  // === Usuario Admin ===
  const passwordHash = await bcrypt.hash('Admin123!', 10);
  const admin = await prisma.usuario.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      username: 'admin',
      email: 'admin@erp.com',
      passwordHash,
      nombre: 'Admin',
      apellidos: 'Sistema',
      sucursalId: sucursal.id,
      almacenId: almacen.id,
      esSistema: true,
    },
  });
  // Asignar rol admin
  await prisma.usuariosRoles.upsert({
    where: { usuarioId_rolId: { usuarioId: admin.id, rolId: rolAdmin.id } },
    update: {},
    create: { usuarioId: admin.id, rolId: rolAdmin.id },
  });
  console.log(`  Admin: admin / Admin123!`);

  // === Motivos de arranque (se editan en Catálogos → Motivos) ===
  const motivosBase: Record<string, string[]> = {
    CANCELACION: ['Error de captura', 'El cliente se arrepintió', 'Precio equivocado', 'Venta duplicada'],
    DEVOLUCION: ['Producto dañado', 'Producto caducado', 'No era lo que pidió', 'Cambio de producto'],
    RETIRO: ['Depósito al banco', 'Pago a proveedor', 'Gastos de la tienda', 'Exceso de efectivo'],
    AJUSTE: ['Conteo físico', 'Error de captura'],
    TRASPASO: ['Reabasto de sucursal', 'Devolución a bodega'],
    VISITA: ['Cliente cerrado', 'Tiene mercancía', 'Sin dinero', 'No estaba el encargado'],
    NO_ENTREGA: ['Cliente cerrado', 'Rechazó la mercancía', 'No tenía para pagar', 'No se encontró el domicilio'],
  };
  let motivosCreados = 0;
  for (const [tipo, lista] of Object.entries(motivosBase)) {
    for (const descripcion of lista) {
      await prisma.motivo.upsert({ where: { tipo_descripcion: { tipo, descripcion } }, update: {}, create: { tipo, descripcion } });
      motivosCreados++;
    }
  }
  // Mermas: catálogo con código, como el CRM (ADR-015).
  const mermas = await sembrarMotivosMerma(prisma);
  console.log(`  Motivos: ${motivosCreados} + merma ${mermas.creados} nuevos, ${mermas.ligados} con código`);

  // === Contabilidad: catálogo base con códigos SAT, cuentas automáticas y tarifa ISR (ADR-013) ===
  const contab = await sembrarContabilidad(prisma);
  console.log(`  Catálogo contable: ${contab.cuentas} cuentas, ${contab.roles} cuentas automáticas`);


  // === Agentes por departamento: grafo y usuarios de sistema (ADR-017) ===
  if (esTienda()) {
    console.log('  Agentes: se omiten, sólo se siembran en el servidor principal (ERP_MODO=TIENDA)');
  } else {
    const agentes = await sembrarAgentes(prisma);
    console.log(`  Agentes: ${agentes.departamentos} departamentos, ${agentes.conexiones} conexiones`);
  }

  // === Usuario de prueba ===
  const vendedorPass = await bcrypt.hash('Vendedor1!', 10);
  const vendedorRol = await prisma.rol.findUnique({ where: { nombre: 'VENDEDOR' } });
  const vendedor = await prisma.usuario.upsert({
    where: { username: 'vendedor' },
    update: {},
    create: {
      username: 'vendedor',
      email: 'vendedor@erp.com',
      passwordHash: vendedorPass,
      nombre: 'Juan',
      apellidos: 'Vendedor',
      sucursalId: sucursal.id,
      almacenId: almacen.id,
    },
  });
  if (vendedorRol) {
    await prisma.usuariosRoles.upsert({
      where: { usuarioId_rolId: { usuarioId: vendedor.id, rolId: vendedorRol.id } },
      update: {},
      create: { usuarioId: vendedor.id, rolId: vendedorRol.id },
    });
  }
  console.log(`  Vendedor: vendedor / Vendedor1!`);

  console.log('\nSeed completado exitosamente!');
}

main()
  .catch((e) => {
    console.error('Error en seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
