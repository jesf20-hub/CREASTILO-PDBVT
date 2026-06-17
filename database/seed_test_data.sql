-- SEED: Productos, Clientes, Proveedores, Inventario

-- ===== MARCAS (20) =====
INSERT INTO marcas (nombre) VALUES
('Coca-Cola'), ('PepsiCo'), ('Bimbo'), ('Kelloggs'), ('Nestlé'),
('Sabritas'), ('Marinela'), ('Lala'), ('Alpura'), ('Sigma'),
('Herdez'), ('La Costeña'), ('Clemente Jacques'), ('Knorr'), ('Mccormick'),
('Jabón Zote'), ('Colgate'), ('Pantene'), ('Aurrera'), ('Genérico');

-- ===== PRODUCTOS (50) =====
INSERT INTO productos (codigo_interno, codigo_barras, descripcion_corta, marca_id, categoria_id, unidad_medida_id, iva, precio_compra, precio_menudeo, precio_mayoreo, precio_distribuidor, estatus)
SELECT c.codigo_interno, c.codigo_barras, c.descripcion_corta,
  (SELECT id FROM marcas WHERE nombre = c.marca LIMIT 1),
  (SELECT id FROM categorias WHERE codigo = c.categoria LIMIT 1),
  c.uom, c.iva, c.pc, c.pm, c.pmy, c.pd, 'ACTIVO'
FROM (VALUES
  ('COC-600ML',     '7501055300012', 'Coca-Cola 600ml',        'Coca-Cola',   'BEBIDAS',   1, 16, 8.50,  14.00, 12.50, 11.00),
  ('COC-2L',        '7501055300029', 'Coca-Cola 2L',           'Coca-Cola',   'BEBIDAS',   1, 16, 18.00, 31.00, 28.00, 25.00),
  ('PEPSI-600ML',   '7501055300036', 'Pepsi Cola 600ml',       'PepsiCo',     'BEBIDAS',   1, 16, 7.50,  12.50, 11.00, 10.00),
  ('SABR-FRITAS-45G','7501055300043', 'Sabritas Original 45g',  'Sabritas',    'BOTANAS',   1, 16, 6.00,  11.00, 9.50,  8.50),
  ('SABR-FRITAS-170G','7501055300050','Sabritas Original 170g', 'Sabritas',    'BOTANAS',   1, 16, 16.00, 29.00, 26.00, 23.00),
  ('BIMBO-PAN-680G', '7501055300067', 'Pan Blanco Bimbo 680g',  'Bimbo',       'ABARROTES', 1, 0,  22.00, 38.00, 34.00, 31.00),
  ('BIMBO-TOST-400G','7501055300074', 'Pan Tostado Bimbo 400g', 'Bimbo',       'ABARROTES', 1, 0,  16.00, 28.00, 25.00, 23.00),
  ('LALA-LECHE-1L', '7501055300081', 'Leche Lala Entera 1L',   'Lala',        'LACTEOS',   1, 0,  14.00, 22.00, 20.00, 18.00),
  ('LALA-YOGURT-1KG','7501055300098','Yogurt Lala Natural 1kg','Lala',        'LACTEOS',   1, 16, 18.00, 31.00, 28.00, 25.00),
  ('NIDO-900G',     '7501055300104', 'Leche Nido 900g',         'Nestlé',      'LACTEOS',   1, 0,  52.00, 89.00, 80.00, 73.00),
  ('NESTLE-CEREAL-300G','7501055300111','Corn Flakes 300g',     'Nestlé',      'ABARROTES', 1, 16, 22.00, 38.00, 34.00, 31.00),
  ('HERDEZ-FRIJ-500G','7501055300128','Frijoles Herdez 500g',   'Herdez',      'CONSERVAS', 1, 0,  12.00, 21.00, 18.50, 16.50),
  ('COST-RAJAS-220G','7501055300135','Rajas La Costeña 220g',   'La Costeña',  'CONSERVAS', 1, 0,  10.00, 18.00, 15.50, 14.00),
  ('COST-ELOTES-350G','7501055300142','Elotes La Costeña 350g', 'La Costeña',  'CONSERVAS', 1, 0,  11.00, 19.00, 16.50, 15.00),
  ('CHURRUMAIS-25G','7501055300159','Churrumais 25g',           'Sabritas',    'BOTANAS',   1, 16, 3.50,  7.00,  6.00,  5.00),
  ('LALA-CREMA-500G','7501055300166','Crema Lala 500g',         'Lala',        'LACTEOS',   1, 16, 19.00, 32.00, 29.00, 26.00),
  ('COC-SIX-355ML', '7501055300173', 'Coca-Cola Sixpack',       'Coca-Cola',   'BEBIDAS',   1, 16, 35.00, 59.00, 53.00, 48.00),
  ('BIMBO-DONAS-240G','7501055300180','Donas Bimbo 240g',       'Bimbo',       'ABARROTES', 1, 16, 18.00, 31.00, 28.00, 25.00),
  -- Productos 19-32
  ('JABON-ZOTE-200G','7501055300197','Jabón Zote 200g',         'Genérico',    'HIGIENE',   1, 16, 7.50,  14.00, 12.00, 10.50),
  ('COLGATE-90ML',  '7501055300203','Colgate Triple 90ml',      'Genérico',    'HIGIENE',   1, 16, 16.00, 28.00, 25.00, 22.00),
  ('PANTENE-200ML', '7501055300210','Pantene Classic 200ml',    'Genérico',    'HIGIENE',   1, 16, 28.00, 48.00, 43.00, 39.00),
  ('GANSITO-50G',   '7501055300227','Gansito Marinela 50g',     'Sabritas',    'DULCES',    1, 16, 7.00,  13.00, 11.50, 10.00),
  ('PINGÜINOS-70G', '7501055300234','Pingüinos Marinela 70g',   'Sabritas',    'DULCES',    1, 16, 10.00, 18.00, 15.50, 14.00),
  ('KITKAT-41G',    '7501055300241','Kit Kat 41g',              'Nestlé',      'DULCES',    1, 16, 9.00,  16.00, 14.00, 12.50),
  ('CARLOSV-38G',   '7501055300258','Carlos V 38g',             'Nestlé',      'DULCES',    1, 16, 8.50,  15.00, 13.00, 11.50),
  ('HARINA-1KG',    '7501055300265','Harina de Trigo 1kg',      'Genérico',    'HARINAS',   2, 0,  11.00, 19.00, 17.00, 15.00),
  ('SAL-1KG',       '7501055300272','Sal de Mesa 1kg',          'Genérico',    'HARINAS',   2, 0,  6.00,  11.00, 9.00,  8.00),
  ('MAYONESA-400G',  '7501055300289','Mayonesa Herdez 400g',    'Herdez',      'CONSERVAS', 1, 16, 22.00, 38.00, 34.00, 31.00),
  ('MAGGI-CUBOS',   '7501055300296','Caldo Maggi 24pz',         'Genérico',    'ABARROTES', 1, 16, 14.00, 24.00, 21.00, 19.00),
  ('PIMIENTA-35G',  '7501055300302','Pimienta McCormick 35g',   'Genérico',    'ABARROTES', 1, 16, 16.00, 28.00, 25.00, 22.00),
  ('MANTECADA-500G','7501055300319','Mantecada Bimbo 500g',     'Bimbo',       'ABARROTES', 1, 16, 20.00, 35.00, 31.00, 28.00),
  ('DORITOS-60G',   '7501055300326','Doritos Nacho 60g',        'Sabritas',    'BOTANAS',   1, 16, 6.50,  12.00, 10.50, 9.00),
  -- Productos 33-50
  ('CHIPS-45G',     '7501055300333','Chips Sal y Limón 45g',    'Sabritas',    'BOTANAS',   1, 16, 6.00,  11.00, 9.50,  8.50),
  ('PEPSI-SIX-355ML','7501055300340','Pepsi Sixpack 355ml',     'PepsiCo',     'BEBIDAS',   1, 16, 32.00, 55.00, 49.00, 44.00),
  ('MANZANA-600ML', '7501055300357','Manzanita Lift 600ml',     'PepsiCo',     'BEBIDAS',   1, 16, 8.00,  13.50, 12.00, 10.50),
  ('BOING-MANGO-1L','7501055300364','Boing Mango 1L',           'Genérico',    'BEBIDAS',   1, 0,  10.00, 17.50, 15.50, 14.00),
  ('JUMEX-DUR-1L',  '7501055300371','Jumex Durazno 1L',         'Genérico',    'BEBIDAS',   1, 0,  12.00, 20.00, 18.00, 16.00),
  ('AGUA-20L',      '7501055300388','Agua Purificada 20L',      'Genérico',    'BEBIDAS',   1, 0,  25.00, 42.00, 38.00, 34.00),
  ('HUEVO-30PZ',    '7501055300395','Huevo Fresco 30pz',        'Genérico',    'ABARROTES', 1, 0,  55.00, 72.00, 65.00, 60.00),
  ('ARROZ-1KG',     '7501055300401','Arroz Morelos 1kg',        'Genérico',    'ABARROTES', 2, 0,  12.00, 20.00, 18.00, 16.00),
  ('FIDEO-200G',    '7501055300418','Fideo Larguito 200g',      'Genérico',    'ABARROTES', 1, 0,  5.00,  9.00,  8.00,  7.00),
  ('ACEITE-1L',     '7501055300425','Aceite Vegetal 1L',        'Genérico',    'ABARROTES', 4, 16, 20.00, 35.00, 31.00, 28.00),
  ('AZUCAR-1KG',    '7501055300432','Azúcar Estándar 1kg',      'Genérico',    'ABARROTES', 2, 0,  11.00, 19.00, 17.00, 15.00),
  ('NESCAFE-200G',  '7501055300449','Nescafé 200g',             'Nestlé',      'ABARROTES', 1, 16, 38.00, 65.00, 58.00, 52.00),
  ('SALSA-VAL-350ML','7501055300456','Salsa Valentina 350ml',   'Genérico',    'ABARROTES', 1, 16, 8.00,  14.00, 12.50, 11.00),
  ('GELATINA-85G',  '7501055300463','Gelatina Waldos 85g',      'Genérico',    'DULCES',    1, 16, 4.50,  8.50,  7.00,  6.00),
  ('AJO-MOLIDO-100G','7501055300470','Ajo Molido 100g',         'Genérico',    'ABARROTES', 1, 0,  6.00,  11.00, 9.50,  8.00),
  ('ENJUAGUE-120ML','7501055300487','Enjuague Bucal 120ml',     'Genérico',    'HIGIENE',   1, 16, 15.00, 26.00, 23.00, 21.00),
  ('PAPEL-HIG-4PZ', '7501055300494','Papel Higiénico 4rollos',  'Genérico',    'HIGIENE',   1, 16, 18.00, 31.00, 28.00, 25.00),
  ('SALSA-MEX-250ML','7501055300500','Salsa Mexicana 250ml',    'Genérico',    'ABARROTES', 1, 16, 9.00,  16.00, 14.00, 12.50)
) AS c(codigo_interno, codigo_barras, descripcion_corta, marca, categoria, uom, iva, pc, pm, pmy, pd);

-- ===== PROVEEDORES (10) =====
INSERT INTO proveedores (codigo, rfc, razon_social, contacto_nombre, contacto_email, contacto_telefono, ciudad, estado, dias_credito, limite_credito, estatus) VALUES
('PROV-COCA',   'COC7602253A1', 'Coca-Cola FEMSA S.A. de C.V.',   'Carlos López',   'carlos@coca.com',    '5551234567', 'CDMX', 'CDMX', 30, 500000, 'ACTIVO'),
('PROV-BIMBO',  'BIM850101H23', 'Grupo Bimbo S.A.B. de C.V.',    'María Pérez',    'maria@bimbo.com',   '5559876543', 'CDMX', 'CDMX', 30, 300000, 'ACTIVO'),
('PROV-LALA',   'LAL9203153B2', 'Lala S.A. de C.V.',              'José García',    'jose@lala.com',     '5552345678', 'Gómez Palacio', 'Durango', 15, 250000, 'ACTIVO'),
('PROV-PEPSI',  'PES7812104C3', 'PepsiCo México S. de R.L.',      'Ana Martínez',   'ana@pepsico.com',   '5558765432', 'CDMX', 'CDMX', 30, 400000, 'ACTIVO'),
('PROV-NESTLE', 'NES9605055D4', 'Nestlé México S.A. de C.V.',     'Roberto Díaz',   'roberto@nestle.com','5553456789', 'CDMX', 'CDMX', 30, 350000, 'ACTIVO'),
('PROV-HERDEZ', 'HER8703056E5', 'Herdez S.A. de C.V.',            'Laura Sánchez',  'laura@herdez.com',  '5557654321', 'CDMX', 'CDMX', 30, 200000, 'ACTIVO'),
('PROV-GENERIC','GEN9107157F6', 'Distribuidora Genérica SA de CV','Pedro Ramírez',  'pedro@gen.com',     '5554567890', 'Ecatepec', 'EdoMex', 15, 100000, 'ACTIVO'),
('PROV-HIGIENE','HIG9508258G7', 'Higiene Personal S.A. de C.V.',  'Sofía Torres',   'sofia@higiene.com', '5556543210', 'Tlalnepantla', 'EdoMex', 30, 150000, 'ACTIVO'),
('PROV-CARNES', 'CAR8801159H8', 'Carnes Frías del Norte S.A.',     'Jorge López',    'jorge@carnes.com',  '5555678901', 'Monterrey', 'Nuevo León', 20, 180000, 'ACTIVO'),
('PROV-CONGEL', 'CON9211050I9', 'Congelados Mexicanos S.A.',       'Diana Ruiz',     'diana@congel.com',  '5555432109', 'Puebla', 'Puebla', 15, 120000, 'ACTIVO');

-- ===== CLIENTES (15) =====
INSERT INTO clientes (codigo, rfc, razon_social, contacto_nombre, contacto_email, contacto_telefono, direccion, colonia, ciudad, estado, dias_credito, limite_credito, cfdi_uso, regimen_fiscal, estatus) VALUES
('CLI-MISC01', 'MISC890101A1', 'Miscelánea El Buen Precio',  'Juan Hernández',  'juan@buenprecio.com', '5512345678', 'Av. Juárez 123', 'Centro', 'CDMX', 'CDMX', 0, 0, 'G01', '601', 'ACTIVO'),
('CLI-MISC02', 'MISC890202B2', 'Tienda Doña Lupita',         'María López',     'lupita@tienda.com',   '5523456789', 'Hidalgo 456', 'Obrera', 'CDMX', 'CDMX', 7, 5000, 'G01', '601', 'ACTIVO'),
('CLI-TIEN03', 'TIEN890303C3', 'Abarrotes El Ranchito',      'Pedro García',    'ranchito@ab.com',     '5534567890', 'Independencia 789', 'Buenavista', 'Ecatepec', 'EdoMex', 15, 15000, 'G01', '601', 'ACTIVO'),
('CLI-TIEN04', 'TIEN890404D4', 'Mini Super Express',         'Ana Martínez',    'express@super.com',   '5545678901', 'Revolución 321', 'Del Valle', 'CDMX', 'CDMX', 0, 0, 'G01', '601', 'ACTIVO'),
('CLI-REST05', 'REST890505E5', 'Restaurante El Sazón',       'Carlos Ruiz',     'sazon@rest.com',      '5556789012', 'Guerrero 654', 'Roma', 'CDMX', 'CDMX', 15, 25000, 'G01', '605', 'ACTIVO'),
('CLI-REST06', 'REST890606F6', 'Taquería Los Primos',        'José Hernández',  'primos@taq.com',      '5567890123', 'Tamaulipas 987', 'Condesa', 'CDMX', 'CDMX', 7, 10000, 'G01', '605', 'ACTIVO'),
('CLI-PUB07',  'PUB890707G7', 'Restaurant Bar La 22',        'Roberto Díaz',    'la22@bar.com',        '5578901234', 'Cuauhtémoc 147', 'Centro', 'Puebla', 'Puebla', 15, 20000, 'G01', '605', 'ACTIVO'),
('CLI-ESC08',  'ESC890808H8', 'Escuela Benito Juárez',       'Laura Sánchez',   'escuela@bj.edu',      '5589012345', 'Educación 258', 'Villa Cortés', 'CDMX', 'CDMX', 30, 30000, 'G01', '601', 'ACTIVO'),
('CLI-FARM09', 'FARM890909I9', 'Farmacia San José',           'Sofía Torres',    'farmacia@sanjose.com','5590123456', 'Salud 369', 'Narvarte', 'CDMX', 'CDMX', 15, 12000, 'G01', '601', 'ACTIVO'),
('CLI-COC10',  'COC891010J0', 'Cocina Económica Lupita',     'Guadalupe Flores','cocina@lupita.com',   '5501234567', 'Cocina 741', 'Centro', 'CDMX', 'CDMX', 7, 8000, 'G01', '601', 'ACTIVO'),
('CLI-MISC11', 'MISC891111K1', 'Miscelánea La Fortuna',      'Miguel Ángel',    'fortuna@misc.com',    '5512345670', 'Fortuna 852', 'Iztapalapa', 'CDMX', 'CDMX', 0, 0, 'G01', '601', 'ACTIVO'),
('CLI-TIEN12', 'TIEN891212L2', 'Tienda La Esperanza',        'Esperanza Gómez', 'esperanza@tda.com',   '5523456780', 'Esperanza 963', 'Neza', 'Nezahualcóyotl', 'EdoMex', 7, 6000, 'G01', '601', 'ACTIVO'),
('CLI-REST13', 'REST891313M3', 'Marisquería El Puerto',      'Jorge López',     'puerto@mar.com',      '5534567891', 'Costero 159', 'Centro', 'Veracruz', 'Veracruz', 15, 35000, 'G01', '605', 'ACTIVO'),
('CLI-HOT14',  'HOT891414N4', 'Hotel Central',               'Diana Ruiz',      'hotel@central.com',   '5545678902', 'Central 753', 'Centro', 'Puebla', 'Puebla', 30, 40000, 'G01', '601', 'ACTIVO'),
('CLI-MISC15', 'MISC891515O5', 'Miscelánea El Ahorro',       'Luis Torres',     'ahorro@misc.com',     '5556789013', 'Ahorro 456', 'Centro', 'CDMX', 'CDMX', 0, 0, 'G01', '601', 'ACTIVO');

-- ===== CATÁLOGOS CFDI (registros faltantes si no existen) =====
INSERT INTO cfdi_catalogos (tipo, codigo, descripcion) VALUES
('REGIMEN_FISCAL', '601', 'General de Ley Personas Morales'),
('REGIMEN_FISCAL', '605', 'Sueldos y Salarios e Ingresos Asimilados a Salarios')
ON CONFLICT (tipo, codigo) DO NOTHING;

-- ===== PROVEEDOR-PRODUCTO =====
INSERT INTO producto_proveedores (producto_id, proveedor_id, codigo_proveedor, ultimo_costo, es_principal)
SELECT p.id, pr.id, p.codigo_interno, p.precio_compra, true
FROM productos p, proveedores pr
WHERE (p.codigo_interno LIKE 'COC%' AND pr.codigo = 'PROV-COCA')
   OR (p.codigo_interno LIKE 'BIMBO%' OR p.codigo_interno LIKE 'MANTECADA%' AND pr.codigo = 'PROV-BIMBO')
   OR (p.codigo_interno LIKE 'LALA%' AND pr.codigo = 'PROV-LALA')
   OR (p.codigo_interno LIKE 'PEPSI%' OR p.codigo_interno LIKE 'MANZANA%' OR p.codigo_interno LIKE 'SABR%' OR p.codigo_interno LIKE 'CHURR%' OR p.codigo_interno LIKE 'DORITOS%' OR p.codigo_interno LIKE 'CHIPS%' OR p.codigo_interno LIKE 'GANSITO%' OR p.codigo_interno LIKE 'PINGÜINOS%' AND pr.codigo = 'PROV-PEPSI')
   OR (p.codigo_interno LIKE 'NIDO%' OR p.codigo_interno LIKE 'NESTLE%' OR p.codigo_interno LIKE 'KITKAT%' OR p.codigo_interno LIKE 'CARLOSV%' OR p.codigo_interno LIKE 'NESCAFE%' AND pr.codigo = 'PROV-NESTLE')
   OR (p.codigo_interno LIKE 'HERDEZ%' OR p.codigo_interno LIKE 'MAYONESA%' AND pr.codigo = 'PROV-HERDEZ')
   OR (p.codigo_interno LIKE 'COST%' AND pr.codigo = 'PROV-HERDEZ')
   OR (p.codigo_interno LIKE 'JABON%' OR p.codigo_interno LIKE 'COLGATE%' OR p.codigo_interno LIKE 'PANTENE%' OR p.codigo_interno LIKE 'ENJUAGUE%' OR p.codigo_interno LIKE 'PAPEL-HIG%' AND pr.codigo = 'PROV-HIGIENE');

-- Resto a proveedor genérico
INSERT INTO producto_proveedores (producto_id, proveedor_id, codigo_proveedor, ultimo_costo, es_principal)
SELECT p.id, pr.id, p.codigo_interno, p.precio_compra, false
FROM productos p, proveedores pr
WHERE pr.codigo = 'PROV-GENERIC'
AND p.id NOT IN (SELECT producto_id FROM producto_proveedores);

-- ===== INVENTARIO INICIAL =====
INSERT INTO inventario (producto_id, almacen_id, existencia_actual, existencia_minima, existencia_maxima, punto_reorden, ultimo_costo, costo_promedio)
SELECT p.id, 1,
  CASE WHEN p.id % 3 = 0 THEN 80 WHEN p.id % 3 = 1 THEN 150 ELSE 200 END,
  CASE WHEN p.id % 3 = 0 THEN 10 WHEN p.id % 3 = 1 THEN 20 ELSE 30 END,
  CASE WHEN p.id % 3 = 0 THEN 300 WHEN p.id % 3 = 1 THEN 500 ELSE 800 END,
  CASE WHEN p.id % 3 = 0 THEN 15 WHEN p.id % 3 = 1 THEN 25 ELSE 40 END,
  p.precio_compra, p.precio_compra
FROM productos p;

-- ===== LOTES (productos perecederos) =====
INSERT INTO producto_lotes (producto_id, proveedor_id, almacen_id, numero_lote, fecha_ingreso, fecha_caducidad, cantidad_inicial, cantidad_actual, costo_unitario)
SELECT p.id, (SELECT id FROM proveedores ORDER BY random() LIMIT 1), 1,
  'L2406-' || p.codigo_interno,
  '2024-06-01', '2024-07-01', i.existencia_actual, i.existencia_actual, p.precio_compra
FROM productos p
JOIN inventario i ON i.producto_id = p.id
WHERE p.descripcion_corta ILIKE '%Leche%' OR p.descripcion_corta ILIKE '%Yogurt%' OR p.descripcion_corta ILIKE '%Crema%' OR p.descripcion_corta ILIKE '%Huevo%';

-- ===== VENTAS DE PRUEBA (5 ventas en mayo con productos aleatorios) =====
DO $$
DECLARE
  v_id INT;
  v_fecha TIMESTAMPTZ;
  v_cli INT;
  v_prod INT;
  v_prec DECIMAL;
  v_cant DECIMAL;
  v_sub DECIMAL;
  v_total_vta DECIMAL;
  v_iva_vta DECIMAL;
  v_folio TEXT;
  v_clients INT[] := ARRAY(SELECT id FROM clientes ORDER BY random());
BEGIN
  FOR i IN 1..5 LOOP
    v_fecha := '2024-05-' || LPAD((10 + i)::TEXT, 2, '0') || 'T10:00:00Z';
    v_cli := v_clients[i];
    v_folio := 'V-' || LPAD(i::TEXT, 5, '0');
    v_total_vta := 0;
    v_iva_vta := 0;

    INSERT INTO ventas (folio, sucursal_id, cliente_id, usuario_id, tipo_venta, subtotal, descuento, iva, total, metodo_pago, estatus, created_at, updated_at)
    VALUES (v_folio, 1, v_cli, 1, 'CONTADO', 0, 0, 0, 0, 'EFECTIVO', 'COMPLETADA', v_fecha, v_fecha)
    RETURNING id INTO v_id;

    FOR j IN 1..(2 + (i % 3)) LOOP
      SELECT p.id, p.precio_menudeo INTO v_prod, v_prec FROM productos p ORDER BY random() LIMIT 1;
      v_cant := 1 + (i + j) % 5;
      v_sub := ROUND(v_cant * v_prec, 2);

      INSERT INTO ventas_detalle (venta_id, producto_id, cantidad, precio_unitario, descuento, iva, subtotal, total)
      VALUES (v_id, v_prod, v_cant, v_prec, 0, 16.00, v_sub, ROUND(v_sub * 1.16, 2));

      v_total_vta := v_total_vta + v_sub;
      v_iva_vta := v_iva_vta + ROUND(v_sub * 0.16, 2);
    END LOOP;

    UPDATE ventas SET subtotal = v_total_vta, iva = v_iva_vta, total = v_total_vta + v_iva_vta WHERE id = v_id;
  END LOOP;
END $$;

-- ===== ÓRDENES DE COMPRA =====
INSERT INTO ordenes_compra (folio, sucursal_id, proveedor_id, almacen_destino_id, fecha_orden, estatus, condicion_pago, subtotal, iva, total, creado_por, aprobado_por, created_at)
VALUES
('OC-202406-001', 1, 1, 1, '2024-06-01', 'APROBADA', 'CREDITO_30', 1905.00, 304.80, 2209.80, 1, 1, NOW()),
('OC-202406-002', 1, 4, 1, '2024-06-02', 'PENDIENTE_APROBACION', 'CREDITO_30', 1490.00, 238.40, 1728.40, 1, 1, NOW());

INSERT INTO ordenes_compra_detalle (orden_id, producto_id, cantidad_ordenada, costo_unitario, subtotal, total)
SELECT 1, p.id, 20, p.precio_compra, ROUND(20 * p.precio_compra, 2), ROUND(20 * p.precio_compra * 1.16, 2)
FROM productos p WHERE p.codigo_interno IN ('COC-600ML','COC-2L','PEPSI-600ML','SABR-FRITAS-45G','LALA-LECHE-1L');

INSERT INTO ordenes_compra_detalle (orden_id, producto_id, cantidad_ordenada, costo_unitario, subtotal, total)
SELECT 2, p.id, 30, p.precio_compra, ROUND(30 * p.precio_compra, 2), ROUND(30 * p.precio_compra * 1.16, 2)
FROM productos p WHERE p.codigo_interno IN ('HERDEZ-FRIJ-500G','CHURRUMAIS-25G','GANSITO-50G','DORITOS-60G');

-- ===== RESUMEN =====
SELECT '✅ SEED COMPLETADO' AS status,
  (SELECT COUNT(*) FROM marcas) AS marcas,
  (SELECT COUNT(*) FROM productos) AS productos,
  (SELECT COUNT(*) FROM clientes) AS clientes,
  (SELECT COUNT(*) FROM proveedores) AS proveedores,
  (SELECT COUNT(*) FROM inventario) AS inventario,
  (SELECT COUNT(*) FROM ventas) AS ventas,
  (SELECT COUNT(*) FROM ordenes_compra) AS ordenes;
