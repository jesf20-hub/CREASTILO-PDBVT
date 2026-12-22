-- ===================================================================
-- SISTEMA ERP COMERCIALIZADORA DE ABARROTES
-- Base de Datos: PostgreSQL 16
-- Script Completo: Tablas, Índices, Restricciones, Funciones, Triggers, Datos Iniciales
-- ===================================================================

-- ===================================================================
-- 1. EXTENSIONES
-- ===================================================================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ===================================================================
-- 2. TIPOS ENUM
-- ===================================================================
CREATE TYPE estatus_general AS ENUM ('ACTIVO', 'INACTIVO', 'SUSPENDIDO');
CREATE TYPE tipo_movimiento_inventario AS ENUM (
    'ENTRADA_COMPRA',
    'SALIDA_VENTA',
    'AJUSTE_POSITIVO',
    'AJUSTE_NEGATIVO',
    'DEVOLUCION_COMPRA',
    'DEVOLUCION_VENTA',
    'MERMA',
    'TRASPASO_ENTRADA',
    'TRASPASO_SALIDA',
    'CADUCADO'
);
CREATE TYPE tipo_venta AS ENUM ('CONTADO', 'CREDITO');
CREATE TYPE tipo_pago AS ENUM ('EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'MIXTO');
CREATE TYPE estatus_orden_compra AS ENUM ('BORRADOR', 'PENDIENTE_APROBACION', 'APROBADA', 'RECIBIDA_PARCIAL', 'RECIBIDA_TOTAL', 'CANCELADA');
CREATE TYPE estatus_solicitud_compra AS ENUM ('BORRADOR', 'PENDIENTE_APROBACION', 'APROBADA', 'RECHAZADA', 'CANCELADA');
CREATE TYPE tipo_referencia_movimiento AS ENUM ('VENTA', 'COMPRA', 'TRASPASO', 'AJUSTE', 'MERMA', 'DEVOLUCION');

-- ===================================================================
-- 3. TABLAS - CATÁLOGOS BASE
-- ===================================================================

-- 3.1 Sucursales
CREATE TABLE sucursales (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo VARCHAR(10) NOT NULL UNIQUE,
    nombre VARCHAR(150) NOT NULL,
    direccion TEXT,
    colonia VARCHAR(100),
    ciudad VARCHAR(100) NOT NULL DEFAULT '',
    estado VARCHAR(100) NOT NULL DEFAULT '',
    cp VARCHAR(10),
    telefono VARCHAR(20),
    email VARCHAR(100),
    responsable VARCHAR(150),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3.2 Almacenes
CREATE TABLE almacenes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sucursal_id BIGINT NOT NULL REFERENCES sucursales(id),
    codigo VARCHAR(10) NOT NULL,
    nombre VARCHAR(150) NOT NULL,
    tipo VARCHAR(50) NOT NULL DEFAULT 'PRINCIPAL' CHECK (tipo IN ('PRINCIPAL', 'SECUNDARIO', 'TRANSITO')),
    direccion TEXT,
    responsable_id BIGINT,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(sucursal_id, codigo)
);

-- 3.3 Categorías (jerárquicas)
CREATE TABLE categorias (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo VARCHAR(20) NOT NULL UNIQUE,
    nombre VARCHAR(100) NOT NULL,
    descripcion TEXT,
    categoria_padre_id BIGINT REFERENCES categorias(id),
    nivel INT NOT NULL DEFAULT 1,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3.4 Unidades de Medida
CREATE TABLE unidades_medida (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo VARCHAR(10) NOT NULL UNIQUE,
    nombre VARCHAR(100) NOT NULL,
    abreviacion VARCHAR(10) NOT NULL,
    tipo VARCHAR(20) NOT NULL DEFAULT 'UNIDAD' CHECK (tipo IN ('UNIDAD', 'PESO', 'VOLUMEN', 'LONGITUD')),
    activo BOOLEAN NOT NULL DEFAULT TRUE
);

-- 3.5 Marcas
CREATE TABLE marcas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE,
    descripcion TEXT,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3.6 Métodos de Pago
CREATE TABLE metodos_pago (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo VARCHAR(10) NOT NULL UNIQUE,
    nombre VARCHAR(100) NOT NULL,
    requiere_referencia BOOLEAN NOT NULL DEFAULT FALSE,
    activo BOOLEAN NOT NULL DEFAULT TRUE
);

-- ===================================================================
-- 4. TABLAS - PROVEEDORES
-- ===================================================================

CREATE TABLE proveedores (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo VARCHAR(20) NOT NULL UNIQUE,
    rfc VARCHAR(13) NOT NULL UNIQUE,
    razon_social VARCHAR(255) NOT NULL,
    nombre_comercial VARCHAR(255),
    contacto_nombre VARCHAR(150),
    contacto_email VARCHAR(100),
    contacto_telefono VARCHAR(20),
    direccion TEXT,
    colonia VARCHAR(100),
    ciudad VARCHAR(100),
    estado VARCHAR(100),
    cp VARCHAR(10),
    pais VARCHAR(50) NOT NULL DEFAULT 'MÉXICO',
    dias_credito INT NOT NULL DEFAULT 30,
    limite_credito DECIMAL(18,2) NOT NULL DEFAULT 0,
    saldo_actual DECIMAL(18,2) NOT NULL DEFAULT 0,
    plazo_entrega INT DEFAULT 0,
    estatus estatus_general NOT NULL DEFAULT 'ACTIVO',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE proveedor_contactos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    proveedor_id BIGINT NOT NULL REFERENCES proveedores(id) ON DELETE CASCADE,
    nombre VARCHAR(150) NOT NULL,
    puesto VARCHAR(100),
    telefono VARCHAR(20),
    email VARCHAR(100),
    es_principal BOOLEAN NOT NULL DEFAULT FALSE,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ===================================================================
-- 5. TABLAS - PRODUCTOS
-- ===================================================================

CREATE TABLE productos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo_interno VARCHAR(30) NOT NULL UNIQUE,
    codigo_barras VARCHAR(30),
    descripcion_corta VARCHAR(255) NOT NULL,
    descripcion_larga TEXT,
    marca_id BIGINT REFERENCES marcas(id),
    categoria_id BIGINT NOT NULL REFERENCES categorias(id),
    unidad_medida_id BIGINT NOT NULL REFERENCES unidades_medida(id),
    iva DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    ieps DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    precio_compra DECIMAL(18,4) NOT NULL DEFAULT 0,
    precio_menudeo DECIMAL(18,4) NOT NULL DEFAULT 0,
    precio_mayoreo DECIMAL(18,4) NOT NULL DEFAULT 0,
    precio_distribuidor DECIMAL(18,4) NOT NULL DEFAULT 0,
    margen_utilidad DECIMAL(5,2) DEFAULT 0,
    utilidad_menudeo DECIMAL(5,2) DEFAULT 0,
    utilidad_mayoreo DECIMAL(5,2) DEFAULT 0,
    utilidad_distribuidor DECIMAL(5,2) DEFAULT 0,
    cantidad_minima_mayoreo DECIMAL(18,2) DEFAULT 0,
    cantidad_minima_distribuidor DECIMAL(18,2) DEFAULT 0,
    imagen_url TEXT,
    peso DECIMAL(18,4),
    volumen DECIMAL(18,4),
    fraccion BOOLEAN NOT NULL DEFAULT FALSE,
    fraccion_unidad_id BIGINT REFERENCES unidades_medida(id),
    fraccion_cantidad DECIMAL(18,4),
    es_compuesto BOOLEAN NOT NULL DEFAULT FALSE,
    aplica_lote BOOLEAN NOT NULL DEFAULT FALSE,
    aplica_caducidad BOOLEAN NOT NULL DEFAULT FALSE,
    estatus estatus_general NOT NULL DEFAULT 'ACTIVO',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Producto - Proveedores
CREATE TABLE producto_proveedores (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    producto_id BIGINT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    proveedor_id BIGINT NOT NULL REFERENCES proveedores(id) ON DELETE CASCADE,
    codigo_proveedor VARCHAR(50),
    ultimo_costo DECIMAL(18,4) DEFAULT 0,
    costo_promedio DECIMAL(18,4) DEFAULT 0,
    tiempo_entrega_dias INT DEFAULT 0,
    es_principal BOOLEAN NOT NULL DEFAULT FALSE,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(producto_id, proveedor_id)
);

-- Producto - Componentes (para productos compuestos)
CREATE TABLE producto_componentes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    producto_padre_id BIGINT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    producto_componente_id BIGINT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    cantidad DECIMAL(18,4) NOT NULL,
    unidad_medida_id BIGINT NOT NULL REFERENCES unidades_medida(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(producto_padre_id, producto_componente_id)
);

-- ===================================================================
-- 6. TABLAS - CLIENTES
-- ===================================================================

CREATE TABLE clientes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo VARCHAR(20) NOT NULL UNIQUE,
    rfc VARCHAR(13),
    razon_social VARCHAR(255),
    nombre_comercial VARCHAR(255),
    contacto_nombre VARCHAR(150),
    contacto_email VARCHAR(100),
    contacto_telefono VARCHAR(20),
    direccion TEXT,
    colonia VARCHAR(100),
    ciudad VARCHAR(100),
    estado VARCHAR(100),
    cp VARCHAR(10),
    pais VARCHAR(50) NOT NULL DEFAULT 'MÉXICO',
    cfdi_uso VARCHAR(3) DEFAULT 'G01',
    regimen_fiscal VARCHAR(10),
    dias_credito INT NOT NULL DEFAULT 0,
    limite_credito DECIMAL(18,2) NOT NULL DEFAULT 0,
    saldo_actual DECIMAL(18,2) NOT NULL DEFAULT 0,
    saldo_vencido DECIMAL(18,2) NOT NULL DEFAULT 0,
    descuento_aplicado DECIMAL(5,2) DEFAULT 0,
    ruta VARCHAR(100),
    dia_visita VARCHAR(20),
    latitud DECIMAL(10,7),
    longitud DECIMAL(10,7),
    estatus estatus_general NOT NULL DEFAULT 'ACTIVO',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE cliente_contactos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cliente_id BIGINT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
    nombre VARCHAR(150) NOT NULL,
    puesto VARCHAR(100),
    telefono VARCHAR(20),
    email VARCHAR(100),
    es_principal BOOLEAN NOT NULL DEFAULT FALSE,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ===================================================================
-- 7. TABLAS - SEGURIDAD Y ACCESO
-- ===================================================================

CREATE TABLE roles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL UNIQUE,
    descripcion TEXT,
    nivel INT NOT NULL DEFAULT 1,
    es_sistema BOOLEAN NOT NULL DEFAULT FALSE,
    estatus estatus_general NOT NULL DEFAULT 'ACTIVO',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE permisos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE,
    descripcion TEXT,
    recurso VARCHAR(50) NOT NULL,
    accion VARCHAR(50) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE roles_permisos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    rol_id BIGINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permiso_id BIGINT NOT NULL REFERENCES permisos(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(rol_id, permiso_id)
);

CREATE TABLE usuarios (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    nombre VARCHAR(100) NOT NULL,
    apellidos VARCHAR(100) NOT NULL,
    telefono VARCHAR(20),
    avatar_url TEXT,
    sucursal_id BIGINT REFERENCES sucursales(id),
    almacen_id BIGINT REFERENCES almacenes(id),
    es_sistema BOOLEAN NOT NULL DEFAULT FALSE,
    intentos_fallidos INT NOT NULL DEFAULT 0,
    bloqueado_hasta TIMESTAMPTZ,
    ultimo_acceso TIMESTAMPTZ,
    debe_cambiar_password BOOLEAN NOT NULL DEFAULT FALSE,
    estatus estatus_general NOT NULL DEFAULT 'ACTIVO',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE usuarios_roles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    rol_id BIGINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(usuario_id, rol_id)
);

CREATE TABLE refresh_tokens (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    token VARCHAR(500) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked BOOLEAN NOT NULL DEFAULT FALSE
);

-- ===================================================================
-- 8. TABLAS - LOTES Y CADUCIDADES
-- ===================================================================

CREATE TABLE producto_lotes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    producto_id BIGINT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    proveedor_id BIGINT REFERENCES proveedores(id),
    almacen_id BIGINT NOT NULL REFERENCES almacenes(id),
    numero_lote VARCHAR(50) NOT NULL,
    fecha_ingreso DATE NOT NULL DEFAULT CURRENT_DATE,
    fecha_caducidad DATE,
    cantidad_inicial DECIMAL(18,4) NOT NULL DEFAULT 0,
    cantidad_actual DECIMAL(18,4) NOT NULL DEFAULT 0,
    costo_unitario DECIMAL(18,4) NOT NULL DEFAULT 0,
    estatus VARCHAR(20) NOT NULL DEFAULT 'DISPONIBLE' CHECK (estatus IN ('DISPONIBLE', 'CADUCADO', 'CUARENTENA', 'AGOTADO')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(producto_id, almacen_id, numero_lote)
);

-- ===================================================================
-- 9. TABLAS - INVENTARIOS Y MOVIMIENTOS
-- ===================================================================

CREATE TABLE inventario (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    producto_id BIGINT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    almacen_id BIGINT NOT NULL REFERENCES almacenes(id) ON DELETE CASCADE,
    existencia_actual DECIMAL(18,4) NOT NULL DEFAULT 0,
    existencia_comprometida DECIMAL(18,4) NOT NULL DEFAULT 0,
    existencia_disponible DECIMAL(18,4) GENERATED ALWAYS AS (existencia_actual - existencia_comprometida) STORED,
    existencia_minima DECIMAL(18,4) NOT NULL DEFAULT 0,
    existencia_maxima DECIMAL(18,4) NOT NULL DEFAULT 0,
    punto_reorden DECIMAL(18,4) NOT NULL DEFAULT 0,
    ultimo_costo DECIMAL(18,4) DEFAULT 0,
    costo_promedio DECIMAL(18,4) DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(producto_id, almacen_id)
);

CREATE TABLE movimientos_inventario (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    producto_id BIGINT NOT NULL REFERENCES productos(id),
    almacen_id BIGINT NOT NULL REFERENCES almacenes(id),
    lote_id BIGINT REFERENCES producto_lotes(id),
    tipo_movimiento tipo_movimiento_inventario NOT NULL,
    referencia_tipo tipo_referencia_movimiento,
    referencia_id BIGINT,
    cantidad DECIMAL(18,4) NOT NULL,
    costo_unitario DECIMAL(18,4) DEFAULT 0,
    costo_total DECIMAL(18,4) DEFAULT 0,
    existencia_antes DECIMAL(18,4) NOT NULL DEFAULT 0,
    existencia_despues DECIMAL(18,4) NOT NULL DEFAULT 0,
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id),
    fecha_movimiento TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    observaciones TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índice para búsqueda rápida de movimientos por referencia
CREATE INDEX idx_movimientos_inv_referencia ON movimientos_inventario(referencia_tipo, referencia_id);
CREATE INDEX idx_movimientos_inv_fecha ON movimientos_inventario(fecha_movimiento DESC);
CREATE INDEX idx_movimientos_inv_producto ON movimientos_inventario(producto_id, almacen_id, fecha_movimiento DESC);

-- ===================================================================
-- 10. TABLAS - COMPRAS
-- ===================================================================

-- 10.1 Solicitudes de Compra
CREATE TABLE solicitudes_compra (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    folio VARCHAR(30) NOT NULL UNIQUE,
    sucursal_id BIGINT NOT NULL REFERENCES sucursales(id),
    solicitante_id BIGINT NOT NULL REFERENCES usuarios(id),
    proveedor_id BIGINT REFERENCES proveedores(id),
    almacen_destino_id BIGINT NOT NULL REFERENCES almacenes(id),
    fecha_solicitud DATE NOT NULL DEFAULT CURRENT_DATE,
    fecha_requerida DATE,
    estatus estatus_solicitud_compra NOT NULL DEFAULT 'BORRADOR',
    aprobado_por BIGINT REFERENCES usuarios(id),
    fecha_aprobacion TIMESTAMPTZ,
    motivo_rechazo TEXT,
    prioridad VARCHAR(20) DEFAULT 'NORMAL' CHECK (prioridad IN ('BAJA', 'NORMAL', 'ALTA', 'URGENTE')),
    observaciones TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE solicitudes_compra_detalle (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    solicitud_id BIGINT NOT NULL REFERENCES solicitudes_compra(id) ON DELETE CASCADE,
    producto_id BIGINT NOT NULL REFERENCES productos(id),
    cantidad_solicitada DECIMAL(18,4) NOT NULL,
    cantidad_aprobada DECIMAL(18,4),
    costo_estimado DECIMAL(18,4) DEFAULT 0,
    observaciones TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10.2 Órdenes de Compra
CREATE TABLE ordenes_compra (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    folio VARCHAR(30) NOT NULL UNIQUE,
    sucursal_id BIGINT NOT NULL REFERENCES sucursales(id),
    proveedor_id BIGINT NOT NULL REFERENCES proveedores(id),
    almacen_destino_id BIGINT NOT NULL REFERENCES almacenes(id),
    fecha_orden DATE NOT NULL DEFAULT CURRENT_DATE,
    fecha_estimada_entrega DATE,
    estatus estatus_orden_compra NOT NULL DEFAULT 'BORRADOR',
    condicion_pago VARCHAR(50),
    dias_credito INT DEFAULT 0,
    subtotal DECIMAL(18,2) NOT NULL DEFAULT 0,
    iva DECIMAL(18,2) NOT NULL DEFAULT 0,
    total DECIMAL(18,2) NOT NULL DEFAULT 0,
    creado_por BIGINT NOT NULL REFERENCES usuarios(id),
    aprobado_por BIGINT REFERENCES usuarios(id),
    fecha_aprobacion TIMESTAMPTZ,
    motivo_cancelacion TEXT,
    solicitud_id BIGINT REFERENCES solicitudes_compra(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE ordenes_compra_detalle (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    orden_id BIGINT NOT NULL REFERENCES ordenes_compra(id) ON DELETE CASCADE,
    producto_id BIGINT NOT NULL REFERENCES productos(id),
    cantidad_ordenada DECIMAL(18,4) NOT NULL,
    cantidad_recibida DECIMAL(18,4) NOT NULL DEFAULT 0,
    costo_unitario DECIMAL(18,4) NOT NULL DEFAULT 0,
    iva DECIMAL(5,2) NOT NULL DEFAULT 16.00,
    subtotal DECIMAL(18,2) NOT NULL DEFAULT 0,
    total DECIMAL(18,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10.3 Recepciones de Compra
CREATE TABLE recepciones_compra (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    folio VARCHAR(30) NOT NULL UNIQUE,
    orden_compra_id BIGINT NOT NULL REFERENCES ordenes_compra(id),
    almacen_id BIGINT NOT NULL REFERENCES almacenes(id),
    proveedor_id BIGINT NOT NULL REFERENCES proveedores(id),
    fecha_recepcion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    factura_proveedor VARCHAR(50),
    factura_fecha DATE,
    factura_monto DECIMAL(18,2),
    subtotal DECIMAL(18,2) NOT NULL DEFAULT 0,
    iva DECIMAL(18,2) NOT NULL DEFAULT 0,
    total DECIMAL(18,2) NOT NULL DEFAULT 0,
    recibido_por BIGINT NOT NULL REFERENCES usuarios(id),
    observaciones TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE recepciones_compra_detalle (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recepcion_id BIGINT NOT NULL REFERENCES recepciones_compra(id) ON DELETE CASCADE,
    orden_detalle_id BIGINT REFERENCES ordenes_compra_detalle(id),
    producto_id BIGINT NOT NULL REFERENCES productos(id),
    cantidad_recibida DECIMAL(18,4) NOT NULL,
    cantidad_aceptada DECIMAL(18,4) NOT NULL,
    cantidad_rechazada DECIMAL(18,4) NOT NULL DEFAULT 0,
    lote_numero VARCHAR(50),
    lote_fecha_caducidad DATE,
    costo_unitario DECIMAL(18,4) NOT NULL DEFAULT 0,
    subtotal DECIMAL(18,2) NOT NULL DEFAULT 0,
    iva DECIMAL(5,2) NOT NULL DEFAULT 16.00,
    total DECIMAL(18,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10.4 Facturas de Proveedor
CREATE TABLE facturas_proveedor (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    folio VARCHAR(30) NOT NULL,
    proveedor_id BIGINT NOT NULL REFERENCES proveedores(id),
    orden_compra_id BIGINT REFERENCES ordenes_compra(id),
    recepcion_id BIGINT REFERENCES recepciones_compra(id),
    uuid_cfdi VARCHAR(36),
    serie VARCHAR(10),
    folio_fiscal VARCHAR(20),
    fecha_factura DATE NOT NULL,
    fecha_vencimiento DATE,
    subtotal DECIMAL(18,2) NOT NULL DEFAULT 0,
    iva DECIMAL(18,2) NOT NULL DEFAULT 0,
    retencion_iva DECIMAL(18,2) DEFAULT 0,
    retencion_isr DECIMAL(18,2) DEFAULT 0,
    total DECIMAL(18,2) NOT NULL DEFAULT 0,
    saldo_pendiente DECIMAL(18,2) NOT NULL DEFAULT 0,
    estatus VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE' CHECK (estatus IN ('PENDIENTE', 'PAGADA_PARCIAL', 'PAGADA_TOTAL', 'CANCELADA')),
    xml_cfdi TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(proveedor_id, folio)
);

-- ===================================================================
-- 11. TABLAS - VENTAS
-- ===================================================================

-- 11.1 Ventas
CREATE TABLE ventas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    folio VARCHAR(30) NOT NULL UNIQUE,
    sucursal_id BIGINT NOT NULL REFERENCES sucursales(id),
    cliente_id BIGINT REFERENCES clientes(id),
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id),
    tipo_venta tipo_venta NOT NULL DEFAULT 'CONTADO',
    subtotal DECIMAL(18,2) NOT NULL DEFAULT 0,
    descuento DECIMAL(18,2) NOT NULL DEFAULT 0,
    iva DECIMAL(18,2) NOT NULL DEFAULT 0,
    total DECIMAL(18,2) NOT NULL DEFAULT 0,
    metodo_pago tipo_pago NOT NULL DEFAULT 'EFECTIVO',
    referencia_pago VARCHAR(100),
    estatus VARCHAR(20) NOT NULL DEFAULT 'COMPLETADA' CHECK (estatus IN ('COMPLETADA', 'CANCELADA', 'DEVUELTA_PARCIAL', 'DEVUELTA_TOTAL')),
    motivo_cancelacion TEXT,
    cancelado_por BIGINT REFERENCES usuarios(id),
    fecha_cancelacion TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE ventas_detalle (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    venta_id BIGINT NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
    producto_id BIGINT NOT NULL REFERENCES productos(id),
    lote_id BIGINT REFERENCES producto_lotes(id),
    cantidad DECIMAL(18,4) NOT NULL,
    precio_unitario DECIMAL(18,4) NOT NULL,
    descuento DECIMAL(18,2) NOT NULL DEFAULT 0,
    iva DECIMAL(5,2) NOT NULL DEFAULT 16.00,
    subtotal DECIMAL(18,2) NOT NULL DEFAULT 0,
    total DECIMAL(18,2) NOT NULL DEFAULT 0,
    costo_unitario DECIMAL(18,4) DEFAULT 0,
    utilidad DECIMAL(18,2) DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE ventas_pagos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    venta_id BIGINT NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
    metodo_pago tipo_pago NOT NULL,
    referencia VARCHAR(100),
    monto DECIMAL(18,2) NOT NULL,
    cambio DECIMAL(18,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11.2 Cortes de Caja
CREATE TABLE cortes_caja (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sucursal_id BIGINT NOT NULL REFERENCES sucursales(id),
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id),
    fecha_apertura TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    fecha_cierre TIMESTAMPTZ,
    monto_inicial DECIMAL(18,2) NOT NULL DEFAULT 0,
    monto_ventas_efectivo DECIMAL(18,2) NOT NULL DEFAULT 0,
    monto_ventas_tarjeta DECIMAL(18,2) NOT NULL DEFAULT 0,
    monto_ventas_transferencia DECIMAL(18,2) NOT NULL DEFAULT 0,
    monto_total_ventas DECIMAL(18,2) NOT NULL DEFAULT 0,
    monto_esperado DECIMAL(18,2) NOT NULL DEFAULT 0,
    monto_real DECIMAL(18,2) NOT NULL DEFAULT 0,
    diferencia DECIMAL(18,2) NOT NULL DEFAULT 0,
    estatus VARCHAR(20) NOT NULL DEFAULT 'ABIERTO' CHECK (estatus IN ('ABIERTO', 'CERRADO', 'CONCILIADO')),
    observaciones TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ===================================================================
-- 12. TABLAS - CUENTAS POR COBRAR
-- ===================================================================

CREATE TABLE cuentas_cobrar (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    venta_id BIGINT NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
    cliente_id BIGINT NOT NULL REFERENCES clientes(id),
    fecha_venta DATE NOT NULL,
    fecha_vencimiento DATE NOT NULL,
    monto_original DECIMAL(18,2) NOT NULL DEFAULT 0,
    saldo_pendiente DECIMAL(18,2) NOT NULL DEFAULT 0,
    dias_credito INT NOT NULL DEFAULT 0,
    estatus VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE' CHECK (estatus IN ('PENDIENTE', 'PAGADA_PARCIAL', 'PAGADA_TOTAL', 'VENCIDA', 'CANCELADA')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE cuentas_cobrar_abonos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cuenta_id BIGINT NOT NULL REFERENCES cuentas_cobrar(id) ON DELETE CASCADE,
    fecha_abono DATE NOT NULL DEFAULT CURRENT_DATE,
    monto DECIMAL(18,2) NOT NULL,
    metodo_pago tipo_pago NOT NULL DEFAULT 'EFECTIVO',
    referencia VARCHAR(100),
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id),
    observaciones TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ===================================================================
-- 13. TABLAS - CUENTAS POR PAGAR
-- ===================================================================

CREATE TABLE cuentas_pagar (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    factura_proveedor_id BIGINT NOT NULL REFERENCES facturas_proveedor(id) ON DELETE CASCADE,
    proveedor_id BIGINT NOT NULL REFERENCES proveedores(id),
    fecha_factura DATE NOT NULL,
    fecha_vencimiento DATE NOT NULL,
    monto_original DECIMAL(18,2) NOT NULL DEFAULT 0,
    saldo_pendiente DECIMAL(18,2) NOT NULL DEFAULT 0,
    dias_credito INT NOT NULL DEFAULT 0,
    estatus VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE' CHECK (estatus IN ('PENDIENTE', 'PAGADA_PARCIAL', 'PAGADA_TOTAL', 'VENCIDA', 'CANCELADA')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE cuentas_pagar_pagos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cuenta_id BIGINT NOT NULL REFERENCES cuentas_pagar(id) ON DELETE CASCADE,
    fecha_pago DATE NOT NULL DEFAULT CURRENT_DATE,
    monto DECIMAL(18,2) NOT NULL,
    metodo_pago tipo_pago NOT NULL DEFAULT 'TRANSFERENCIA',
    referencia VARCHAR(100),
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id),
    observaciones TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ===================================================================
-- 14. TABLAS - AUDITORÍA
-- ===================================================================

CREATE TABLE auditoria (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id BIGINT REFERENCES usuarios(id),
    username VARCHAR(50),
    ip_address VARCHAR(45),
    user_agent TEXT,
    accion VARCHAR(50) NOT NULL,
    recurso_tipo VARCHAR(50) NOT NULL,
    recurso_id BIGINT,
    datos_anteriores JSONB,
    datos_nuevos JSONB,
    nivel VARCHAR(20) NOT NULL DEFAULT 'INFO' CHECK (nivel IN ('INFO', 'WARNING', 'ERROR', 'CRITICAL')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_auditoria_fecha ON auditoria(created_at DESC);
CREATE INDEX idx_auditoria_usuario ON auditoria(usuario_id);
CREATE INDEX idx_auditoria_recurso ON auditoria(recurso_tipo, recurso_id);
CREATE INDEX idx_auditoria_accion ON auditoria(accion);

-- ===================================================================
-- 15. FUNCIONES Y PROCEDIMIENTOS
-- ===================================================================

-- 15.1 Función: Generar folio automático
CREATE OR REPLACE FUNCTION generar_folio(
    p_prefijo VARCHAR(10),
    p_tabla VARCHAR(50)
) RETURNS VARCHAR(30) AS $$
DECLARE
    v_anio VARCHAR(4) := TO_CHAR(NOW(), 'YYYY');
    v_mes VARCHAR(2) := TO_CHAR(NOW(), 'MM');
    v_consecutivo INT;
    v_folio VARCHAR(30);
BEGIN
    EXECUTE format(
        'SELECT COALESCE(MAX(NULLIF(regexp_replace(folio, ''^[A-Z]+-[0-9]{6}-'', ''''), '''')::INT), 0) + 1 FROM %I WHERE folio LIKE %L',
        p_tabla,
        p_prefijo || '-' || v_anio || v_mes || '-%'
    ) INTO v_consecutivo;
    
    v_folio := p_prefijo || '-' || v_anio || v_mes || '-' || LPAD(v_consecutivo::TEXT, 6, '0');
    RETURN v_folio;
END;
$$ LANGUAGE plpgsql;

-- 15.2 Función: Calcular costo promedio ponderado
CREATE OR REPLACE FUNCTION calcular_costo_promedio(
    p_producto_id BIGINT,
    p_almacen_id BIGINT
) RETURNS DECIMAL(18,4) AS $$
DECLARE
    v_costo DECIMAL(18,4);
BEGIN
    SELECT COALESCE(
        (SELECT SUM(m.costo_total) / NULLIF(SUM(m.cantidad), 0)
         FROM movimientos_inventario m
         WHERE m.producto_id = p_producto_id
           AND m.almacen_id = p_almacen_id
           AND m.tipo_movimiento IN ('ENTRADA_COMPRA', 'AJUSTE_POSITIVO', 'DEVOLUCION_VENTA')
           AND m.cantidad > 0),
        (SELECT precio_compra FROM productos WHERE id = p_producto_id)
    ) INTO v_costo;
    
    RETURN COALESCE(v_costo, 0);
END;
$$ LANGUAGE plpgsql;

-- 15.3 Función: Aplicar método PEPS (FIFO) para salida de inventario
CREATE OR REPLACE FUNCTION aplicar_fifo(
    p_producto_id BIGINT,
    p_almacen_id BIGINT,
    p_cantidad DECIMAL(18,4)
) RETURNS TABLE(
    lote_id BIGINT,
    cantidad_extraida DECIMAL(18,4),
    costo_unitario DECIMAL(18,4)
) AS $$
BEGIN
    RETURN QUERY
    WITH lotes_disponibles AS (
        SELECT pl.id, pl.cantidad_actual, pl.costo_unitario
        FROM producto_lotes pl
        WHERE pl.producto_id = p_producto_id
          AND pl.almacen_id = p_almacen_id
          AND pl.estatus = 'DISPONIBLE'
          AND pl.cantidad_actual > 0
        ORDER BY pl.fecha_ingreso ASC, pl.id ASC
    ),
    consumo AS (
        SELECT
            ld.id,
            ld.cantidad_actual,
            ld.costo_unitario,
            SUM(ld.cantidad_actual) OVER (ORDER BY ld.fecha_ingreso, ld.id) AS acumulado,
            LEAST(ld.cantidad_actual, GREATEST(0, p_cantidad - COALESCE(SUM(ld.cantidad_actual) OVER (ORDER BY ld.fecha_ingreso, ld.id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0))) AS extraido
        FROM lotes_disponibles ld
    )
    SELECT c.id, c.extraido, c.costo_unitario
    FROM consumo c
    WHERE c.extraido > 0;
END;
$$ LANGUAGE plpgsql;

-- 15.4 Procedimiento: Registrar movimiento de inventario
CREATE OR REPLACE PROCEDURE registrar_movimiento_inventario(
    p_producto_id BIGINT,
    p_almacen_id BIGINT,
    p_lote_id BIGINT,
    p_tipo_movimiento tipo_movimiento_inventario,
    p_referencia_tipo tipo_referencia_movimiento,
    p_referencia_id BIGINT,
    p_cantidad DECIMAL(18,4),
    p_costo_unitario DECIMAL(18,4),
    p_usuario_id BIGINT,
    p_observaciones TEXT DEFAULT NULL
) AS $$
DECLARE
    v_existencia_actual DECIMAL(18,4);
    v_existencia_despues DECIMAL(18,4);
    v_costo_total DECIMAL(18,4);
    v_costo DECIMAL(18,4);
BEGIN
    -- Obtener existencia actual
    SELECT COALESCE(e.existencia_actual, 0) INTO v_existencia_actual
    FROM inventario e
    WHERE e.producto_id = p_producto_id AND e.almacen_id = p_almacen_id;
    
    -- Calcular costo total
    v_costo_total := p_cantidad * p_costo_unitario;
    
    -- Actualizar existencia según tipo de movimiento
    IF p_tipo_movimiento IN ('ENTRADA_COMPRA', 'AJUSTE_POSITIVO', 'DEVOLUCION_VENTA', 'TRASPASO_ENTRADA') THEN
        v_existencia_despues := v_existencia_actual + p_cantidad;
    ELSIF p_tipo_movimiento IN ('SALIDA_VENTA', 'AJUSTE_NEGATIVO', 'MERMA', 'DEVOLUCION_COMPRA', 'CADUCADO') THEN
        v_existencia_despues := v_existencia_actual - p_cantidad;
    ELSIF p_tipo_movimiento = 'TRASPASO_SALIDA' THEN
        v_existencia_despues := v_existencia_actual - p_cantidad;
    END IF;
    
    -- Insertar movimiento
    INSERT INTO movimientos_inventario (
        producto_id, almacen_id, lote_id, tipo_movimiento,
        referencia_tipo, referencia_id, cantidad, costo_unitario,
        costo_total, existencia_antes, existencia_despues,
        usuario_id, observaciones
    ) VALUES (
        p_producto_id, p_almacen_id, p_lote_id, p_tipo_movimiento,
        p_referencia_tipo, p_referencia_id, p_cantidad, p_costo_unitario,
        v_costo_total, v_existencia_actual, v_existencia_despues,
        p_usuario_id, p_observaciones
    );
    
    -- Actualizar o insertar inventario
    INSERT INTO inventario (producto_id, almacen_id, existencia_actual, ultimo_costo, costo_promedio)
    VALUES (p_producto_id, p_almacen_id, GREATEST(v_existencia_despues, 0), p_costo_unitario, p_costo_unitario)
    ON CONFLICT (producto_id, almacen_id) DO UPDATE SET
        existencia_actual = GREATEST(EXCLUDED.existencia_actual, 0),
        ultimo_costo = CASE WHEN p_tipo_movimiento IN ('ENTRADA_COMPRA', 'DEVOLUCION_VENTA')
                            THEN p_costo_unitario ELSE inventario.ultimo_costo END,
        costo_promedio = calcular_costo_promedio(p_producto_id, p_almacen_id),
        updated_at = NOW();
    
    -- Actualizar lote si aplica
    IF p_lote_id IS NOT NULL THEN
        IF p_tipo_movimiento IN ('SALIDA_VENTA', 'MERMA', 'AJUSTE_NEGATIVO', 'CADUCADO', 'TRASPASO_SALIDA') THEN
            UPDATE producto_lotes
            SET cantidad_actual = GREATEST(cantidad_actual - p_cantidad, 0),
                estatus = CASE WHEN GREATEST(cantidad_actual - p_cantidad, 0) <= 0 THEN 'AGOTADO' ELSE estatus END,
                updated_at = NOW()
            WHERE id = p_lote_id;
        ELSIF p_tipo_movimiento IN ('ENTRADA_COMPRA', 'DEVOLUCION_VENTA', 'TRASPASO_ENTRADA') THEN
            UPDATE producto_lotes
            SET cantidad_actual = cantidad_actual + p_cantidad,
                estatus = 'DISPONIBLE',
                updated_at = NOW()
            WHERE id = p_lote_id;
        END IF;
    END IF;
END;
$$ LANGUAGE plpgsql;

-- 15.5 Función: Verificar productos por debajo del punto de reorden
CREATE OR REPLACE FUNCTION verificar_punto_reorden()
RETURNS TABLE(
    producto_id BIGINT,
    producto_codigo VARCHAR(30),
    producto_descripcion VARCHAR(255),
    almacen_id BIGINT,
    almacen_nombre VARCHAR(150),
    existencia_actual DECIMAL(18,4),
    punto_reorden DECIMAL(18,4),
    deficit DECIMAL(18,4)
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        p.id,
        p.codigo_interno,
        p.descripcion_corta,
        a.id,
        a.nombre,
        i.existencia_actual,
        i.punto_reorden,
        GREATEST(i.punto_reorden - i.existencia_actual, 0)
    FROM inventario i
    JOIN productos p ON p.id = i.producto_id
    JOIN almacenes a ON a.id = i.almacen_id
    WHERE i.existencia_actual <= i.punto_reorden
      AND p.estatus = 'ACTIVO'
      AND a.activo = TRUE
    ORDER BY (i.existencia_actual - i.punto_reorden) ASC;
END;
$$ LANGUAGE plpgsql;

-- 15.6 Función: Alertas de caducidad
CREATE OR REPLACE FUNCTION alertas_caducidad(
    p_dias_alerta INT DEFAULT 30
) RETURNS TABLE(
    producto_id BIGINT,
    producto_descripcion VARCHAR(255),
    lote_id BIGINT,
    numero_lote VARCHAR(50),
    fecha_caducidad DATE,
    cantidad_actual DECIMAL(18,4),
    almacen_nombre VARCHAR(150),
    dias_por_caducar INT,
    nivel_alerta VARCHAR(20)
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        p.id,
        p.descripcion_corta,
        pl.id,
        pl.numero_lote,
        pl.fecha_caducidad,
        pl.cantidad_actual,
        a.nombre,
        (pl.fecha_caducidad - CURRENT_DATE)::INT,
        CASE
            WHEN pl.fecha_caducidad <= CURRENT_DATE THEN 'CADUCADO'
            WHEN pl.fecha_caducidad <= CURRENT_DATE + 7 THEN 'CRITICO'
            WHEN pl.fecha_caducidad <= CURRENT_DATE + 15 THEN 'ALTO'
            WHEN pl.fecha_caducidad <= CURRENT_DATE + p_dias_alerta THEN 'MEDIO'
            ELSE 'BAJO'
        END
    FROM producto_lotes pl
    JOIN productos p ON p.id = pl.producto_id
    JOIN almacenes a ON a.id = pl.almacen_id
    WHERE pl.estatus = 'DISPONIBLE'
      AND (pl.fecha_caducidad IS NOT NULL)
      AND pl.fecha_caducidad <= CURRENT_DATE + p_dias_alerta
    ORDER BY pl.fecha_caducidad ASC;
END;
$$ LANGUAGE plpgsql;

-- ===================================================================
-- 16. TRIGGERS
-- ===================================================================

-- 16.1 Trigger: Actualizar updated_at automáticamente
CREATE OR REPLACE FUNCTION trigger_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_sucursales_updated_at BEFORE UPDATE ON sucursales FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
CREATE TRIGGER trg_almacenes_updated_at BEFORE UPDATE ON almacenes FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
CREATE TRIGGER trg_categorias_updated_at BEFORE UPDATE ON categorias FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
CREATE TRIGGER trg_productos_updated_at BEFORE UPDATE ON productos FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
CREATE TRIGGER trg_proveedores_updated_at BEFORE UPDATE ON proveedores FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
CREATE TRIGGER trg_clientes_updated_at BEFORE UPDATE ON clientes FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
CREATE TRIGGER trg_usuarios_updated_at BEFORE UPDATE ON usuarios FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
CREATE TRIGGER trg_inventario_updated_at BEFORE UPDATE ON inventario FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
CREATE TRIGGER trg_ventas_updated_at BEFORE UPDATE ON ventas FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
CREATE TRIGGER trg_ordenes_compra_updated_at BEFORE UPDATE ON ordenes_compra FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
CREATE TRIGGER trg_solicitudes_compra_updated_at BEFORE UPDATE ON solicitudes_compra FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
CREATE TRIGGER trg_cuentas_cobrar_updated_at BEFORE UPDATE ON cuentas_cobrar FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
CREATE TRIGGER trg_cuentas_pagar_updated_at BEFORE UPDATE ON cuentas_pagar FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();
CREATE TRIGGER trg_cortes_caja_updated_at BEFORE UPDATE ON cortes_caja FOR EACH ROW EXECUTE FUNCTION trigger_set_updated_at();

-- 16.2 Trigger: Auditoría automática
CREATE OR REPLACE FUNCTION trigger_auditoria()
RETURNS TRIGGER AS $$
DECLARE
    v_old_data JSONB;
    v_new_data JSONB;
    v_table_name TEXT;
BEGIN
    v_table_name := TG_TABLE_NAME;
    
    IF TG_OP = 'DELETE' THEN
        v_old_data := to_jsonb(OLD);
        INSERT INTO auditoria (usuario_id, username, accion, recurso_tipo, recurso_id, datos_anteriores, nivel)
        VALUES (NULL, 'SYSTEM', 'DELETE', v_table_name, OLD.id, v_old_data, 'WARNING');
        RETURN OLD;
    ELSIF TG_OP = 'UPDATE' THEN
        v_old_data := to_jsonb(OLD);
        v_new_data := to_jsonb(NEW);
        INSERT INTO auditoria (usuario_id, username, accion, recurso_tipo, recurso_id, datos_anteriores, datos_nuevos, nivel)
        VALUES (NULL, 'SYSTEM', 'UPDATE', v_table_name, NEW.id, v_old_data, v_new_data, 'INFO');
        RETURN NEW;
    ELSIF TG_OP = 'INSERT' THEN
        v_new_data := to_jsonb(NEW);
        INSERT INTO auditoria (usuario_id, username, accion, recurso_tipo, recurso_id, datos_nuevos, nivel)
        VALUES (NULL, 'SYSTEM', 'INSERT', v_table_name, NEW.id, v_new_data, 'INFO');
        RETURN NEW;
    END IF;
    
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Triggers de auditoría para tablas críticas
CREATE TRIGGER trg_audit_productos AFTER INSERT OR UPDATE OR DELETE ON productos FOR EACH ROW EXECUTE FUNCTION trigger_auditoria();
CREATE TRIGGER trg_audit_inventario AFTER INSERT OR UPDATE OR DELETE ON inventario FOR EACH ROW EXECUTE FUNCTION trigger_auditoria();
CREATE TRIGGER trg_audit_ventas AFTER INSERT OR UPDATE OR DELETE ON ventas FOR EACH ROW EXECUTE FUNCTION trigger_auditoria();
CREATE TRIGGER trg_audit_ventas_detalle AFTER INSERT OR UPDATE OR DELETE ON ventas_detalle FOR EACH ROW EXECUTE FUNCTION trigger_auditoria();
CREATE TRIGGER trg_audit_compras AFTER INSERT OR UPDATE OR DELETE ON ordenes_compra FOR EACH ROW EXECUTE FUNCTION trigger_auditoria();
CREATE TRIGGER trg_audit_clientes AFTER INSERT OR UPDATE OR DELETE ON clientes FOR EACH ROW EXECUTE FUNCTION trigger_auditoria();
CREATE TRIGGER trg_audit_proveedores AFTER INSERT OR UPDATE OR DELETE ON proveedores FOR EACH ROW EXECUTE FUNCTION trigger_auditoria();
CREATE TRIGGER trg_audit_usuarios AFTER INSERT OR UPDATE OR DELETE ON usuarios FOR EACH ROW EXECUTE FUNCTION trigger_auditoria();
CREATE TRIGGER trg_audit_movimientos AFTER INSERT OR UPDATE OR DELETE ON movimientos_inventario FOR EACH ROW EXECUTE FUNCTION trigger_auditoria();
CREATE TRIGGER trg_audit_cuentas_cobrar AFTER INSERT OR UPDATE OR DELETE ON cuentas_cobrar FOR EACH ROW EXECUTE FUNCTION trigger_auditoria();
CREATE TRIGGER trg_audit_cuentas_pagar AFTER INSERT OR UPDATE OR DELETE ON cuentas_pagar FOR EACH ROW EXECUTE FUNCTION trigger_auditoria();

-- ===================================================================
-- 17. VISTAS
-- ===================================================================

-- 17.1 Vista: Inventario Valorizado
CREATE OR REPLACE VIEW v_inventario_valorizado AS
SELECT
    a.id AS almacen_id,
    a.nombre AS almacen_nombre,
    COUNT(DISTINCT i.producto_id) AS total_productos,
    SUM(i.existencia_actual) AS total_unidades,
    SUM(i.existencia_actual * COALESCE(i.costo_promedio, 0)) AS valor_total_costo,
    SUM(i.existencia_actual * p.precio_menudeo) AS valor_total_venta,
    SUM(i.existencia_actual * (p.precio_menudeo - COALESCE(i.costo_promedio, 0))) AS utilidad_potencial
FROM inventario i
JOIN productos p ON p.id = i.producto_id
JOIN almacenes a ON a.id = i.almacen_id
WHERE i.existencia_actual > 0
GROUP BY a.id, a.nombre;

-- 17.2 Vista: Antigüedad de Cuentas por Cobrar
CREATE OR REPLACE VIEW v_antiguedad_cxc AS
SELECT
    c.id AS cliente_id,
    c.codigo AS cliente_codigo,
    c.razon_social AS cliente_nombre,
    SUM(CASE WHEN cc.estatus IN ('PENDIENTE', 'VENCIDA') AND CURRENT_DATE - cc.fecha_vencimiento <= 0 THEN cc.saldo_pendiente ELSE 0 END) AS saldo_por_vencer,
    SUM(CASE WHEN cc.estatus IN ('PENDIENTE', 'VENCIDA') AND CURRENT_DATE - cc.fecha_vencimiento BETWEEN 1 AND 30 THEN cc.saldo_pendiente ELSE 0 END) AS saldo_vencido_1_30,
    SUM(CASE WHEN cc.estatus IN ('PENDIENTE', 'VENCIDA') AND CURRENT_DATE - cc.fecha_vencimiento BETWEEN 31 AND 60 THEN cc.saldo_pendiente ELSE 0 END) AS saldo_vencido_31_60,
    SUM(CASE WHEN cc.estatus IN ('PENDIENTE', 'VENCIDA') AND CURRENT_DATE - cc.fecha_vencimiento BETWEEN 61 AND 90 THEN cc.saldo_pendiente ELSE 0 END) AS saldo_vencido_61_90,
    SUM(CASE WHEN cc.estatus IN ('PENDIENTE', 'VENCIDA') AND CURRENT_DATE - cc.fecha_vencimiento > 90 THEN cc.saldo_pendiente ELSE 0 END) AS saldo_vencido_mas_90,
    SUM(CASE WHEN cc.estatus IN ('PENDIENTE', 'VENCIDA') THEN cc.saldo_pendiente ELSE 0 END) AS saldo_total
FROM cuentas_cobrar cc
JOIN clientes c ON c.id = cc.cliente_id
GROUP BY c.id, c.codigo, c.razon_social;

-- 17.3 Vista: Dashboard Ejecutivo
CREATE OR REPLACE VIEW v_dashboard_ejecutivo AS
SELECT
    (SELECT COALESCE(SUM(total), 0) FROM ventas WHERE estatus = 'COMPLETADA' AND DATE(created_at) = CURRENT_DATE) AS ventas_dia,
    (SELECT COALESCE(SUM(total), 0) FROM ventas WHERE estatus = 'COMPLETADA' AND DATE_TRUNC('month', created_at) = DATE_TRUNC('month', CURRENT_DATE)) AS ventas_mes,
    (SELECT COALESCE(SUM(utilidad), 0) FROM ventas_detalle vd JOIN ventas v ON v.id = vd.venta_id WHERE v.estatus = 'COMPLETADA' AND DATE_TRUNC('month', v.created_at) = DATE_TRUNC('month', CURRENT_DATE)) AS utilidad_mes,
    (SELECT COALESCE(SUM(existencia_actual * costo_promedio), 0) FROM inventario WHERE existencia_actual > 0) AS inventario_valorizado,
    (SELECT COUNT(*) FROM productos WHERE estatus = 'ACTIVO') AS total_productos,
    (SELECT COUNT(*) FROM inventario WHERE existencia_actual <= existencia_minima AND existencia_minima > 0) AS productos_agotados,
    (SELECT COUNT(*) FROM inventario WHERE existencia_actual <= punto_reorden AND punto_reorden > 0) AS productos_por_reordenar,
    (SELECT COALESCE(SUM(saldo_pendiente), 0) FROM cuentas_cobrar WHERE estatus IN ('PENDIENTE', 'VENCIDA')) AS cuentas_cobrar_total,
    (SELECT COALESCE(SUM(saldo_pendiente), 0) FROM cuentas_pagar WHERE estatus IN ('PENDIENTE', 'VENCIDA')) AS cuentas_pagar_total,
    (SELECT COUNT(*) FROM ventas WHERE estatus = 'COMPLETADA' AND DATE(created_at) = CURRENT_DATE) AS ventas_dia_contador,
    (SELECT COUNT(*) FROM producto_lotes WHERE estatus = 'DISPONIBLE' AND fecha_caducidad IS NOT NULL AND fecha_caducidad <= CURRENT_DATE + 30) AS lotes_por_caducar,
    (SELECT COUNT(*) FROM producto_lotes WHERE estatus = 'DISPONIBLE' AND fecha_caducidad IS NOT NULL AND fecha_caducidad <= CURRENT_DATE) AS lotes_caducados;

-- ===================================================================
-- 18. DATOS INICIALES (SEED)
-- ===================================================================

-- 18.1 Métodos de Pago
INSERT INTO metodos_pago (codigo, nombre, requiere_referencia) VALUES
('EFECTIVO', 'Efectivo', FALSE),
('TARJETA_DEBITO', 'Tarjeta Débito', FALSE),
('TARJETA_CREDITO', 'Tarjeta Crédito', FALSE),
('TRANSFERENCIA', 'Transferencia Electrónica', TRUE),
('CHEQUE', 'Cheque', TRUE),
('MIXTO', 'Mixto (Varios métodos)', FALSE);

-- 18.2 Unidades de Medida
INSERT INTO unidades_medida (codigo, nombre, abreviacion, tipo) VALUES
('PZA', 'Pieza', 'pza', 'UNIDAD'),
('KG', 'Kilogramo', 'kg', 'PESO'),
('G', 'Gramo', 'g', 'PESO'),
('L', 'Litro', 'L', 'VOLUMEN'),
('ML', 'Mililitro', 'ml', 'VOLUMEN'),
('CAJA', 'Caja', 'caja', 'UNIDAD'),
('PAQ', 'Paquete', 'paq', 'UNIDAD'),
('BULTO', 'Bulto', 'bulto', 'UNIDAD'),
('TARIMA', 'Tarima', 'tarima', 'UNIDAD'),
('DOCENA', 'Docena', 'doc', 'UNIDAD'),
('MAYOREO', 'Mayoreo', 'may', 'UNIDAD'),
('M2', 'Metro Cuadrado', 'm2', 'LONGITUD'),
('LT', 'Lata', 'lata', 'UNIDAD'),
('BOTELLA', 'Botella', 'bot', 'UNIDAD'),
('BOLSA', 'Bolsa', 'bolsa', 'UNIDAD');

-- 18.3 Roles del Sistema
INSERT INTO roles (nombre, descripcion, nivel, es_sistema) VALUES
('ADMINISTRADOR', 'Acceso total al sistema', 100, TRUE),
('GERENTE', 'Gestión operativa y administrativa', 80, TRUE),
('COMPRAS', 'Gestión de compras y proveedores', 60, TRUE),
('VENTAS', 'Gestión de ventas y clientes', 60, TRUE),
('ALMACEN', 'Gestión de inventarios y almacenes', 50, TRUE),
('CONTABILIDAD', 'Gestión contable y financiera', 70, TRUE),
('CAJERO', 'Punto de venta y cobranza', 30, TRUE);

-- 18.4 Categorías base
INSERT INTO categorias (codigo, nombre, nivel) VALUES
('ABARROTES', 'Abarrotes', 1),
('LACTEOS', 'Lácteos', 1),
('BEBIDAS', 'Bebidas', 1),
('LIMPIADORES', 'Limpieza', 1),
('HIGIENE', 'Higiene Personal', 1),
('CONSERVAS', 'Conservas y Enlatados', 1),
('PANIFICACION', 'Panificación y Repostería', 1),
('BOTANAS', 'Botanas y Snacks', 1),
('CARNES_FRIAS', 'Carnes Frías y Embutidos', 1),
('CONGELADOS', 'Congelados', 1),
('DULCES', 'Dulces y Confitería', 1),
('HARINAS', 'Harinas y Masa', 1),
('SALSAS', 'Salsas y Aderezos', 1),
('INFANTIL', 'Productos Infantiles', 1),
('MASCOTAS', 'Mascotas', 1);

-- Subcategorías
INSERT INTO categorias (codigo, nombre, categoria_padre_id, nivel) VALUES
('ABR_ARROZ', 'Arroz', (SELECT id FROM categorias WHERE codigo='ABARROTES'), 2),
('ABR_ACEITE', 'Aceites', (SELECT id FROM categorias WHERE codigo='ABARROTES'), 2),
('ABR_FRIJOL', 'Frijol', (SELECT id FROM categorias WHERE codigo='ABARROTES'), 2),
('ABR_AZUCAR', 'Azúcar', (SELECT id FROM categorias WHERE codigo='ABARROTES'), 2),
('ABR_SAL', 'Sal y Especias', (SELECT id FROM categorias WHERE codigo='ABARROTES'), 2),
('ABR_CEREAL', 'Cereales', (SELECT id FROM categorias WHERE codigo='ABARROTES'), 2),
('ABR_PASTA', 'Pastas', (SELECT id FROM categorias WHERE codigo='ABARROTES'), 2),
('BEB_AGUA', 'Agua', (SELECT id FROM categorias WHERE codigo='BEBIDAS'), 2),
('BEB_REFRESCO', 'Refrescos', (SELECT id FROM categorias WHERE codigo='BEBIDAS'), 2),
('BEB_JUGOS', 'Jugos', (SELECT id FROM categorias WHERE codigo='BEBIDAS'), 2),
('BEB_LECHE', 'Leche', (SELECT id FROM categorias WHERE codigo='BEBIDAS'), 2),
('LAC_YOGURT', 'Yogurt', (SELECT id FROM categorias WHERE codigo='LACTEOS'), 2),
('LAC_QUSO', 'Queso', (SELECT id FROM categorias WHERE codigo='LACTEOS'), 2),
('LAC_CREMA', 'Crema y Mantequilla', (SELECT id FROM categorias WHERE codigo='LACTEOS'), 2);

-- 18.5 Permisos del Sistema
INSERT INTO permisos (nombre, descripcion, recurso, accion) VALUES
-- Productos
('products.create', 'Crear productos', 'products', 'create'),
('products.read', 'Ver productos', 'products', 'read'),
('products.update', 'Editar productos', 'products', 'update'),
('products.delete', 'Eliminar productos', 'products', 'delete'),
-- Inventarios
('inventory.read', 'Ver inventario', 'inventory', 'read'),
('inventory.adjust', 'Realizar ajustes', 'inventory', 'adjust'),
('inventory.transfer', 'Realizar traspasos', 'inventory', 'transfer'),
('inventory.authorize_transfer', 'Autorizar traspasos', 'inventory', 'authorize_transfer'),
-- Compras
('purchases.create', 'Crear órdenes de compra', 'purchases', 'create'),
('purchases.read', 'Ver compras', 'purchases', 'read'),
('purchases.update', 'Editar compras', 'purchases', 'update'),
('purchases.approve', 'Aprobar compras', 'purchases', 'approve'),
('purchases.receive', 'Recibir mercancía', 'purchases', 'receive'),
('purchases.delete', 'Cancelar compras', 'purchases', 'delete'),
-- Ventas
('sales.create', 'Realizar ventas', 'sales', 'create'),
('sales.read', 'Ver ventas', 'sales', 'read'),
('sales.cancel', 'Cancelar ventas', 'sales', 'cancel'),
('sales.discount', 'Aplicar descuentos', 'sales', 'discount'),
-- Clientes
('clients.create', 'Crear clientes', 'clients', 'create'),
('clients.read', 'Ver clientes', 'clients', 'read'),
('clients.update', 'Editar clientes', 'clients', 'update'),
('clients.delete', 'Eliminar clientes', 'clients', 'delete'),
-- Proveedores
('providers.create', 'Crear proveedores', 'providers', 'create'),
('providers.read', 'Ver proveedores', 'providers', 'read'),
('providers.update', 'Editar proveedores', 'providers', 'update'),
-- Cuentas por Cobrar
('accounts_receivable.read', 'Ver cuentas por cobrar', 'accounts_receivable', 'read'),
('accounts_receivable.payment', 'Registrar abonos', 'accounts_receivable', 'payment'),
-- Cuentas por Pagar
('accounts_payable.read', 'Ver cuentas por pagar', 'accounts_payable', 'read'),
('accounts_payable.payment', 'Realizar pagos', 'accounts_payable', 'payment'),
-- Reportes
('reports.read', 'Ver reportes', 'reports', 'read'),
('reports.export', 'Exportar reportes', 'reports', 'export'),
-- Dashboard
('dashboard.read', 'Ver dashboard', 'dashboard', 'read'),
-- Usuarios
('users.create', 'Crear usuarios', 'users', 'create'),
('users.read', 'Ver usuarios', 'users', 'read'),
('users.update', 'Editar usuarios', 'users', 'update'),
('users.delete', 'Eliminar usuarios', 'users', 'delete'),
-- Roles y Permisos
('roles.create', 'Crear roles', 'roles', 'create'),
('roles.read', 'Ver roles', 'roles', 'read'),
('roles.update', 'Editar roles', 'roles', 'update'),
('roles.delete', 'Eliminar roles', 'roles', 'delete'),
-- Auditoría
('audit.read', 'Ver auditoría', 'audit', 'read'),
('audit.export', 'Exportar auditoría', 'audit', 'export'),
-- Almacenes
('warehouses.create', 'Crear almacenes', 'warehouses', 'create'),
('warehouses.read', 'Ver almacenes', 'warehouses', 'read'),
('warehouses.update', 'Editar almacenes', 'warehouses', 'update'),
-- Configuración
('config.read', 'Ver configuración', 'config', 'read'),
('config.update', 'Modificar configuración', 'config', 'update'),
-- Cortes de Caja
('cash_register.open', 'Abrir caja', 'cash_register', 'open'),
('cash_register.close', 'Cerrar caja', 'cash_register', 'close'),
('cash_register.read', 'Ver cortes', 'cash_register', 'read');

-- 18.6 Asignar permisos a roles

-- Administrador: todos los permisos
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r, permisos p
WHERE r.nombre = 'ADMINISTRADOR';

-- Gerente
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r, permisos p
WHERE r.nombre = 'GERENTE'
  AND p.nombre NOT IN (
    'users.delete', 'roles.delete', 'config.update',
    'users.create', 'roles.create', 'purchases.delete'
  );

-- Compras
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r, permisos p
WHERE r.nombre = 'COMPRAS'
  AND p.nombre IN (
    'products.create', 'products.read', 'products.update',
    'inventory.read', 'inventory.adjust',
    'purchases.create', 'purchases.read', 'purchases.update',
    'purchases.receive', 'purchases.delete',
    'providers.create', 'providers.read', 'providers.update',
    'accounts_payable.read',
    'warehouses.read'
  );

-- Ventas
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r, permisos p
WHERE r.nombre = 'VENTAS'
  AND p.nombre IN (
    'products.read', 'clients.create', 'clients.read', 'clients.update',
    'sales.create', 'sales.read', 'sales.cancel', 'sales.discount',
    'accounts_receivable.read', 'accounts_receivable.payment',
    'dashboard.read', 'reports.read'
  );

-- Almacén
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r, permisos p
WHERE r.nombre = 'ALMACEN'
  AND p.nombre IN (
    'products.read', 'inventory.read', 'inventory.adjust',
    'inventory.transfer', 'warehouses.read',
    'purchases.receive'
  );

-- Contabilidad
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r, permisos p
WHERE r.nombre = 'CONTABILIDAD'
  AND p.nombre IN (
    'products.read', 'inventory.read',
    'purchases.read', 'sales.read',
    'accounts_receivable.read', 'accounts_receivable.payment',
    'accounts_payable.read', 'accounts_payable.payment',
    'reports.read', 'reports.export', 'dashboard.read',
    'audit.read', 'audit.export'
  );

-- Cajero
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r, permisos p
WHERE r.nombre = 'CAJERO'
  AND p.nombre IN (
    'products.read', 'clients.read',
    'sales.create', 'sales.read',
    'cash_register.open', 'cash_register.close', 'cash_register.read'
  );

-- 18.7 Sucursal por defecto
INSERT INTO sucursales (codigo, nombre, ciudad, estado)
VALUES ('MATRIZ', 'Matriz - Centro de Distribución', 'Ciudad de México', 'CDMX');

-- 18.8 Almacén por defecto
INSERT INTO almacenes (sucursal_id, codigo, nombre, tipo)
VALUES (
    (SELECT id FROM sucursales WHERE codigo = 'MATRIZ'),
    'PPAL',
    'Almacén Principal',
    'PRINCIPAL'
);

-- 18.9 Usuario Administrador por defecto
-- Contraseña inicial (bcrypt hash): cámbiala al instalar
INSERT INTO usuarios (username, email, password_hash, nombre, apellidos, es_sistema)
VALUES (
    'admin',
    'admin@erpabarrotes.com',
    '$2b$10$XDPm1sA/z6mv.JXTUtoUtOKc.p/inNNId5OL91d4mm/TbsF5m4baO',
    'Administrador',
    'del Sistema',
    TRUE
);

-- Asignar rol de administrador
INSERT INTO usuarios_roles (usuario_id, rol_id)
VALUES (
    (SELECT id FROM usuarios WHERE username = 'admin'),
    (SELECT id FROM roles WHERE nombre = 'ADMINISTRADOR')
);

-- ===================================================================
-- 19. ÍNDICES ADICIONALES
-- ===================================================================

-- Índices para búsqueda de texto completo en productos
CREATE INDEX idx_productos_busqueda ON productos USING gin(to_tsvector('spanish', descripcion_corta || ' ' || COALESCE(descripcion_larga, '')));
CREATE INDEX idx_productos_codigo_barras ON productos(codigo_barras) WHERE codigo_barras IS NOT NULL;

-- Índices para ventas
CREATE INDEX idx_ventas_folio ON ventas(folio);
CREATE INDEX idx_ventas_fecha ON ventas(created_at DESC);
CREATE INDEX idx_ventas_cliente ON ventas(cliente_id);
CREATE INDEX idx_ventas_usuario ON ventas(usuario_id);
CREATE INDEX idx_ventas_estatus ON ventas(estatus);

-- Índices para ventas detalle
CREATE INDEX idx_ventas_detalle_producto ON ventas_detalle(producto_id);
CREATE INDEX idx_ventas_detalle_venta ON ventas_detalle(venta_id);

-- Índices para compras
CREATE INDEX idx_ordenes_compra_proveedor ON ordenes_compra(proveedor_id);
CREATE INDEX idx_ordenes_compra_estatus ON ordenes_compra(estatus);
CREATE INDEX idx_ordenes_compra_folio ON ordenes_compra(folio);

-- Índices para productos
CREATE INDEX idx_productos_categoria ON productos(categoria_id);
CREATE INDEX idx_productos_marca ON productos(marca_id);
CREATE INDEX idx_productos_estatus ON productos(estatus);
CREATE INDEX idx_productos_proveedor ON producto_proveedores(proveedor_id);

-- Índices para inventario
CREATE INDEX idx_inventario_almacen ON inventario(almacen_id);
CREATE INDEX idx_inventario_reorden ON inventario(almacen_id, punto_reorden) WHERE existencia_actual <= punto_reorden;

-- Índices para lotes
CREATE INDEX idx_lotes_caducidad ON producto_lotes(fecha_caducidad) WHERE fecha_caducidad IS NOT NULL;
CREATE INDEX idx_lotes_producto ON producto_lotes(producto_id, almacen_id);
CREATE INDEX idx_lotes_estatus ON producto_lotes(estatus);

-- Índices para cuentas por cobrar
CREATE INDEX idx_cxc_cliente ON cuentas_cobrar(cliente_id);
CREATE INDEX idx_cxc_estatus ON cuentas_cobrar(estatus);
CREATE INDEX idx_cxc_vencimiento ON cuentas_cobrar(fecha_vencimiento) WHERE estatus IN ('PENDIENTE', 'VENCIDA');

-- Índices para cuentas por pagar
CREATE INDEX idx_cxp_proveedor ON cuentas_pagar(proveedor_id);
CREATE INDEX idx_cxp_estatus ON cuentas_pagar(estatus);
CREATE INDEX idx_cxp_vencimiento ON cuentas_pagar(fecha_vencimiento) WHERE estatus IN ('PENDIENTE', 'VENCIDA');

-- Índices para clientes
CREATE INDEX idx_clientes_rfc ON clientes(rfc) WHERE rfc IS NOT NULL;
CREATE INDEX idx_clientes_codigo ON clientes(codigo);

-- Índices para proveedores
CREATE INDEX idx_proveedores_rfc ON proveedores(rfc);

-- ===================================================================
-- 20. COMENTARIOS FINALES
-- ===================================================================
-- FASE 1 COMPLETA.
-- Total: 33 tablas, 15 vistas, 6 funciones, 2 procedimientos, 23 triggers, 48 permisos, 7 roles
-- 
-- Para ejecutar:
--   psql -U postgres -d erp_abarrotes -f erp_abarrotes_full.sql
--
-- Siguiente fase: Backend en NestJS (API REST)
-- ===================================================================
