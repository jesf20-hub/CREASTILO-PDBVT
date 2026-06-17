import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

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

  // === Permisos ===
  const recursos = ['dashboard', 'sales', 'products', 'purchases', 'inventory', 'clients', 'providers',
    'accounts_receivable', 'accounts_payable', 'users', 'roles', 'reports', 'audit', 'cfdi',
    'warehouses', 'cortes', 'commissions', 'promotions', 'catalog', 'configuracion', 'cotizaciones',
    'devoluciones', 'backup'];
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
    { nombre: 'cortes.close', recurso: 'cortes', accion: 'close' },
    { nombre: 'cfdi.stamp', recurso: 'cfdi', accion: 'stamp' },
    { nombre: 'cfdi.cancel', recurso: 'cfdi', accion: 'cancel' },
    { nombre: 'reports.export', recurso: 'reports', accion: 'export' },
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
