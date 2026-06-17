-- ===================================================================
-- MÓDULOS ADICIONALES: CFDI 4.0, COMISIONES, PROMOCIONES
-- PostgreSQL 16
-- ===================================================================

-- ===================================================================
-- 1. CFDI 4.0 - FACTURACIÓN ELECTRÓNICA
-- ===================================================================

-- Catálogos SAT (CFDI 4.0)
CREATE TABLE cfdi_catalogos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tipo VARCHAR(50) NOT NULL,
    codigo VARCHAR(10) NOT NULL,
    descripcion VARCHAR(500) NOT NULL,
    vigencia_desde DATE,
    vigencia_hasta DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(tipo, codigo)
);

-- Complementos de CFDI
CREATE TABLE cfdi_complementos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    venta_id BIGINT NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
    uuid VARCHAR(36) NOT NULL UNIQUE,
    serie VARCHAR(10),
    folio VARCHAR(20),
    no_certificado VARCHAR(20),
    fecha_timbrado TIMESTAMPTZ NOT NULL,
    xml_timbrado TEXT,
    cadena_original TEXT,
    sello_cfdi TEXT,
    sello_sat TEXT,
    qr_url TEXT,
    estatus VARCHAR(20) NOT NULL DEFAULT 'TIMBRADO' CHECK (estatus IN ('TIMBRADO', 'CANCELADO', 'ERROR')),
    motivo_cancelacion VARCHAR(50),
    fecha_cancelacion TIMESTAMPTZ,
    uuid_relacionado VARCHAR(36),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_cfdi_uuid ON cfdi_complementos(uuid);
CREATE INDEX idx_cfdi_venta ON cfdi_complementos(venta_id);

-- Configuración del PAC
CREATE TABLE cfdi_configuracion (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    rfc_emisor VARCHAR(13) NOT NULL,
    razon_social_emisor VARCHAR(255) NOT NULL,
    regimen_fiscal VARCHAR(10) NOT NULL,
    codigo_postal VARCHAR(5) NOT NULL,
    pac_nombre VARCHAR(50) NOT NULL DEFAULT 'SWSCAP',
    pac_url VARCHAR(255),
    pac_usuario VARCHAR(100),
    pac_password_encrypted VARCHAR(500),
    pac_llave_publica TEXT,
    pac_llave_privada TEXT,
    certificado_pfx BYTEA,
    certificado_numero VARCHAR(20),
    certificado_vigencia_desde DATE,
    certificado_vigencia_hasta DATE,
    serie_factura VARCHAR(10) NOT NULL DEFAULT 'F',
    folio_actual INT NOT NULL DEFAULT 1,
    ambiente VARCHAR(10) NOT NULL DEFAULT 'PRUEBAS' CHECK (ambiente IN ('PRUEBAS', 'PRODUCCION')),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ===================================================================
-- 2. COMISIONES
-- ===================================================================

CREATE TABLE comisiones_config (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vendedor_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    tipo_calculo VARCHAR(30) NOT NULL DEFAULT 'PORCENTAJE_UTILIDAD' CHECK (tipo_calculo IN ('PORCENTAJE_VENTA', 'PORCENTAJE_UTILIDAD', 'MONTO_FIJO')),
    valor_config DECIMAL(10,4) NOT NULL DEFAULT 0,
    aplica_categoria_id BIGINT REFERENCES categorias(id),
    aplica_producto_id BIGINT REFERENCES productos(id),
    porcentaje_comision DECIMAL(5,2) NOT NULL DEFAULT 0,
    monto_minimo_venta DECIMAL(18,2) DEFAULT 0,
    meta_mensual DECIMAL(18,2) DEFAULT 0,
    bono_meta DECIMAL(5,2) DEFAULT 0,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    vigencia_desde DATE NOT NULL DEFAULT CURRENT_DATE,
    vigencia_hasta DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE comisiones_calculadas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    venta_id BIGINT NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
    vendedor_id BIGINT NOT NULL REFERENCES usuarios(id),
    venta_total DECIMAL(18,2) NOT NULL DEFAULT 0,
    utilidad_venta DECIMAL(18,2) NOT NULL DEFAULT 0,
    base_calculo DECIMAL(18,2) NOT NULL DEFAULT 0,
    porcentaje_aplicado DECIMAL(5,2) NOT NULL DEFAULT 0,
    monto_comision DECIMAL(18,2) NOT NULL DEFAULT 0,
    estatus VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE' CHECK (estatus IN ('PENDIENTE', 'PAGADA', 'CANCELADA')),
    fecha_pago TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE comisiones_pagos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vendedor_id BIGINT NOT NULL REFERENCES usuarios(id),
    periodo_inicio DATE NOT NULL,
    periodo_fin DATE NOT NULL,
    monto_total DECIMAL(18,2) NOT NULL DEFAULT 0,
    estatus VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE' CHECK (estatus IN ('PENDIENTE', 'AUTORIZADO', 'PAGADO', 'CANCELADO')),
    autorizado_por BIGINT REFERENCES usuarios(id),
    fecha_pago TIMESTAMPTZ,
    comprobante_pago TEXT,
    observaciones TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ===================================================================
-- 3. PROMOCIONES
-- ===================================================================

CREATE TABLE promociones (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo VARCHAR(30) NOT NULL UNIQUE,
    nombre VARCHAR(200) NOT NULL,
    descripcion TEXT,
    tipo_promocion VARCHAR(30) NOT NULL CHECK (tipo_promocion IN (
        'DESCUENTO_PORCENTAJE', 'DESCUENTO_MONTO',
        '2X1', 'PAQUETE', 'VOLUMEN',
        'DESCUENTO_CLIENTE', 'DESCUENTO_PRODUCTO'
    )),
    valor_descuento DECIMAL(10,2) NOT NULL DEFAULT 0,
    tipo_descuento VARCHAR(10) NOT NULL DEFAULT 'PORCENTAJE' CHECK (tipo_descuento IN ('PORCENTAJE', 'MONTO')),
    cantidad_minima DECIMAL(18,2) DEFAULT 0,
    monto_minimo_compra DECIMAL(18,2) DEFAULT 0,
    aplica_todos_productos BOOLEAN NOT NULL DEFAULT TRUE,
    aplica_todos_clientes BOOLEAN NOT NULL DEFAULT TRUE,
    prioridad INT NOT NULL DEFAULT 0,
    uso_maximo_por_cliente INT DEFAULT 0,
    uso_maximo_total INT DEFAULT 0,
    usos_actuales INT NOT NULL DEFAULT 0,
    fecha_inicio TIMESTAMPTZ NOT NULL,
    fecha_fin TIMESTAMPTZ,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE promociones_productos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    promocion_id BIGINT NOT NULL REFERENCES promociones(id) ON DELETE CASCADE,
    producto_id BIGINT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    descuento_adicional DECIMAL(10,2) DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(promocion_id, producto_id)
);

CREATE TABLE promociones_clientes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    promocion_id BIGINT NOT NULL REFERENCES promociones(id) ON DELETE CASCADE,
    cliente_id BIGINT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
    precio_especial DECIMAL(18,4),
    descuento_especial DECIMAL(5,2),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(promocion_id, cliente_id)
);

CREATE TABLE promociones_paquetes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    promocion_id BIGINT NOT NULL REFERENCES promociones(id) ON DELETE CASCADE,
    producto_id BIGINT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    cantidad DECIMAL(18,4) NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ===================================================================
-- 4. DATOS INICIALES - CATÁLOGOS SAT CFDI 4.0
-- ===================================================================

-- Regímenes Fiscales
INSERT INTO cfdi_catalogos (tipo, codigo, descripcion) VALUES
('REGIMEN_FISCAL', '601', 'General de Ley Personas Morales'),
('REGIMEN_FISCAL', '603', 'Personas Morales con Fines no Lucrativos'),
('REGIMEN_FISCAL', '605', 'Sueldos y Salarios e Ingresos Asimilados a Salarios'),
('REGIMEN_FISCAL', '606', 'Arrendamiento'),
('REGIMEN_FISCAL', '607', 'Régimen de Enajenación o Adquisición de Bienes'),
('REGIMEN_FISCAL', '608', 'Demás ingresos'),
('REGIMEN_FISCAL', '610', 'Residentes en el Extranjero sin Establecimiento Permanente en México'),
('REGIMEN_FISCAL', '611', 'Ingresos por Dividendos (Socios y Accionistas)'),
('REGIMEN_FISCAL', '612', 'Personas Físicas con Actividades Empresariales y Profesionales'),
('REGIMEN_FISCAL', '614', 'Ingresos por intereses'),
('REGIMEN_FISCAL', '615', 'Régimen de los ingresos por obtención de premios'),
('REGIMEN_FISCAL', '616', 'Sin obligaciones fiscales'),
('REGIMEN_FISCAL', '620', 'Sociedades Cooperativas de Producción que optan por diferir sus ingresos'),
('REGIMEN_FISCAL', '621', 'Incorporación Fiscal'),
('REGIMEN_FISCAL', '622', 'Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras'),
('REGIMEN_FISCAL', '623', 'Opcional para Grupos de Sociedades'),
('REGIMEN_FISCAL', '624', 'Coordinados'),
('REGIMEN_FISCAL', '625', 'Régimen de las Actividades Empresariales con ingresos a través de Plataformas Tecnológicas'),
('REGIMEN_FISCAL', '626', 'Régimen Simplificado de Confianza');

-- Usos del CFDI
INSERT INTO cfdi_catalogos (tipo, codigo, descripcion) VALUES
('USO_CFDI', 'G01', 'Adquisición de mercancias'),
('USO_CFDI', 'G02', 'Devoluciones, descuentos o bonificaciones'),
('USO_CFDI', 'G03', 'Gastos en general'),
('USO_CFDI', 'I01', 'Construcciones'),
('USO_CFDI', 'I02', 'Mobiliario y equipo de oficina por inversiones'),
('USO_CFDI', 'I03', 'Equipo de transporte'),
('USO_CFDI', 'I04', 'Equipo de computo y accesorios'),
('USO_CFDI', 'I05', 'Dados, troqueles, moldes, matrices y herramental'),
('USO_CFDI', 'I06', 'Comunicaciones telefónicas'),
('USO_CFDI', 'I07', 'Comunicaciones satelitales'),
('USO_CFDI', 'I08', 'Otra maquinaria y equipo'),
('USO_CFDI', 'D01', 'Honorarios médicos, dentales y gastos hospitalarios'),
('USO_CFDI', 'D02', 'Gastos médicos por incapacidad o discapacidad'),
('USO_CFDI', 'D03', 'Gastos funerales'),
('USO_CFDI', 'D04', 'Donativos'),
('USO_CFDI', 'D05', 'Intereses reales efectivamente pagados por créditos hipotecarios'),
('USO_CFDI', 'D06', 'Aportaciones voluntarias al SAR'),
('USO_CFDI', 'D07', 'Primas por seguros de gastos médicos'),
('USO_CFDI', 'D08', 'Gastos de transportación escolar obligatoria'),
('USO_CFDI', 'D09', 'Depósitos en cuentas para el ahorro, primas que tengan como base planes de retiro'),
('USO_CFDI', 'D10', 'Pagos por servicios educativos (colegiaturas)'),
('USO_CFDI', 'P01', 'Por definir'),
('USO_CFDI', 'CP01', 'Pagos'),
('USO_CFDI', 'CN01', 'Nómina');

-- Formas de Pago
INSERT INTO cfdi_catalogos (tipo, codigo, descripcion) VALUES
('FORMA_PAGO', '01', 'Efectivo'),
('FORMA_PAGO', '02', 'Cheque nominativo'),
('FORMA_PAGO', '03', 'Transferencia electrónica de fondos'),
('FORMA_PAGO', '04', 'Tarjeta de crédito'),
('FORMA_PAGO', '28', 'Tarjeta de débito'),
('FORMA_PAGO', '99', 'Por definir');

-- Métodos de Pago
INSERT INTO cfdi_catalogos (tipo, codigo, descripcion) VALUES
('METODO_PAGO', 'PUE', 'Pago en una sola exhibición'),
('METODO_PAGO', 'PPD', 'Pago en parcialidades o diferido');
