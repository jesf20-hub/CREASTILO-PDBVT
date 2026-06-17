import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS configuracion_general (
    id SERIAL PRIMARY KEY,
    empresa_nombre VARCHAR(200) NOT NULL DEFAULT '',
    empresa_rfc VARCHAR(20) NOT NULL DEFAULT '',
    empresa_direccion TEXT,
    empresa_telefono VARCHAR(20),
    empresa_email VARCHAR(100),
    iva_porcentaje DECIMAL(5,2) DEFAULT 16,
    moneda VARCHAR(10) DEFAULT 'MXN',
    logo_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
  )`);

  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS cotizaciones (
    id SERIAL PRIMARY KEY,
    folio VARCHAR(30) UNIQUE NOT NULL,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id),
    sucursal_id INTEGER NOT NULL REFERENCES sucursales(id),
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    fecha_cotizacion DATE DEFAULT NOW(),
    validez_dias INTEGER DEFAULT 7,
    estatus VARCHAR(20) DEFAULT 'ACTIVA',
    subtotal DECIMAL(18,2) DEFAULT 0,
    iva DECIMAL(18,2) DEFAULT 0,
    total DECIMAL(18,2) DEFAULT 0,
    observaciones TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
  )`);

  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS cotizaciones_detalles (
    id SERIAL PRIMARY KEY,
    cotizacion_id INTEGER NOT NULL REFERENCES cotizaciones(id) ON DELETE CASCADE,
    producto_id INTEGER NOT NULL REFERENCES productos(id),
    cantidad DECIMAL(18,4) DEFAULT 1,
    precio_unitario DECIMAL(18,4) DEFAULT 0,
    descuento DECIMAL(18,2) DEFAULT 0,
    subtotal DECIMAL(18,2) DEFAULT 0,
    iva DECIMAL(18,2) DEFAULT 0,
    total DECIMAL(18,2) DEFAULT 0
  )`);

  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS devoluciones (
    id SERIAL PRIMARY KEY,
    folio VARCHAR(30) UNIQUE NOT NULL,
    venta_id INTEGER NOT NULL REFERENCES ventas(id),
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    fecha_devolucion DATE DEFAULT NOW(),
    motivo TEXT NOT NULL,
    tipo_devolucion VARCHAR(30) DEFAULT 'DEVOLUCION',
    estatus VARCHAR(20) DEFAULT 'COMPLETADA',
    subtotal DECIMAL(18,2) DEFAULT 0,
    iva DECIMAL(18,2) DEFAULT 0,
    total DECIMAL(18,2) DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
  )`);

  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS devoluciones_detalles (
    id SERIAL PRIMARY KEY,
    devolucion_id INTEGER NOT NULL REFERENCES devoluciones(id) ON DELETE CASCADE,
    venta_detalle_id INTEGER NOT NULL REFERENCES ventas_detalle(id),
    producto_id INTEGER NOT NULL REFERENCES productos(id),
    cantidad DECIMAL(18,4) DEFAULT 0,
    precio_unitario DECIMAL(18,4) DEFAULT 0,
    subtotal DECIMAL(18,2) DEFAULT 0,
    iva DECIMAL(18,2) DEFAULT 0,
    total DECIMAL(18,2) DEFAULT 0
  )`);

  await prisma.$executeRawUnsafe(`ALTER TABLE ventas ADD COLUMN IF NOT EXISTS cotizacion_id INTEGER REFERENCES cotizaciones(id)`);

  console.log('All tables created successfully');
}

main().catch(console.error).finally(() => prisma.$disconnect());
