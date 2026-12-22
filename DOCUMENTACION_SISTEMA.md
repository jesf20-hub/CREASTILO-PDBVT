# ERP Abarrotes - Documentación del Sistema

## 1. ¿Qué es?

Sistema ERP para una comercializadora de abarrotes al mayoreo en México. Gestiona inventarios, ventas (POS), compras, clientes, proveedores, cuentas por cobrar/pagar, facturación electrónica CFDI 4.0, comisiones de vendedores y promociones.

---

## 2. Stack Tecnológico

| Capa | Tecnología |
|------|-----------|
| Frontend Web | React 18 + TypeScript + Vite 5 + TailwindCSS 3 |
| Frontend Estado | Zustand 4 + TanStack React Query 5 |
| Backend | NestJS 10 + TypeScript |
| ORM | Prisma 5 |
| Base de Datos | PostgreSQL 16 |
| Autenticación | Passport JWT + bcrypt |
| Documentación API | Swagger (http://localhost:3000/api/docs) |
| Mobile | Flutter (Dart) |

---

## 3. Estructura del Proyecto

```
Nueva carpeta/
├── FASE1_ARQUITECTURA.md    - Documento de arquitectura original
├── start_servers.cmd        - Script para iniciar backend y frontend
├── DOCUMENTACION_SISTEMA.md - Este documento
│
├── backend/                 - API REST (NestJS, puerto 3000)
│   ├── .env                 - Configuración (DB, JWT, CORS)
│   ├── prisma/schema.prisma - Esquema completo de BD (48 modelos)
│   ├── src/
│   │   ├── main.ts          - Punto de entrada (prefijo /api/v1)
│   │   ├── common/          - Guards, decorators, filtros compartidos
│   │   ├── prisma/          - Servicio Prisma (conexión BD)
│   │   └── 17 módulos/      - Cada uno con controller, service, module, dto/
│   └── dist/                - Código compilado (producción)
│
├── frontend/                - SPA React (Vite, puerto 5173)
│   ├── src/
│   │   ├── App.tsx          - Router (22 rutas)
│   │   ├── pages/           - 23 componentes de página
│   │   ├── services/api.ts  - Cliente Axios (todos los endpoints)
│   │   ├── stores/          - Zustand (authStore)
│   │   ├── types/           - Interfaces TypeScript
│   │   └── components/layout/ - Sidebar, Layout
│   └── dist/                - Build estático
│
├── database/                - Scripts SQL
│   ├── erp_abarrotes_full.sql    - Esquema completo
│   ├── erp_modulos_extra.sql     - CFDI, comisiones, promociones
│   └── seed_test_data.sql        - Datos de prueba
│
└── mobile/                  - App Flutter (en desarrollo)
```

---

## 4. Módulos del Sistema (Backend)

Cada módulo es una carpeta en `backend/src/` con su propio controller, service, module y dto/.

| Módulo | Prefixo API | Funcionalidad |
|--------|-------------|---------------|
| Auth | `/auth` | Login, refresh token, perfil, logout |
| Users | `/users` | CRUD de usuarios |
| Products | `/products` | CRUD productos + catálogos (categorías, marcas, unidades) |
| Inventory | `/inventory` | Consulta existencias, movimientos, ajustes, traspasos |
| Sales | `/sales` | POS: crear venta, listar, cancelar |
| Purchases | `/purchases` | Órdenes de compra, recepciones |
| Clients | `/clients` | CRUD clientes |
| Providers | `/providers` | CRUD proveedores |
| Accounts Receivable | `/accounts-receivable` | CxC, antigüedad, pagos |
| Accounts Payable | `/accounts-payable` | CxP, pagos |
| Warehouses | `/warehouses` | Catálogo de almacenes |
| Reports | `/reports` | Reportes inventario, ventas, compras, top productos |
| Dashboard | `/dashboard` | KPIs ejecutivos |
| Audit | `/audit` | Bitácora de auditoría |
| CFDI | `/cfdi` | Facturación electrónica 4.0 (timbrar, cancelar, config) |
| Commissions | `/commissions` | Configuración, cálculo y pago de comisiones |
| Promotions | `/promotions` | CRUD promociones y consulta por producto |

Todas las rutas están prefijadas con `/api/v1`.

---

## 5. Base de Datos (PostgreSQL)

**Conexión:** `localhost:5432/erp_abarrotes`

El esquema se define en `backend/prisma/schema.prisma` (1171 líneas). Para modificar la BD:

1. Editar `schema.prisma`
2. Ejecutar `npx prisma generate` (regenera el cliente TypeScript)
3. Ejecutar `npx prisma db push` (sincroniza esquema con BD)

### Principales modelos (48 total):

**Catálogos base:** Sucursal, Almacen, Categoria (jerárquica), UnidadMedida, Marca

**Productos:** Producto, ProductoProveedor, ProductoComponente (recetas/ensambles), ProductoLote

**Clientes/Proveedores:** Cliente, ClienteContacto, Proveedor, ProveedorContacto

**Seguridad:** Usuario, Rol, Permiso, RolesPermisos, UsuariosRoles, RefreshToken

**Inventario:** Inventario (existencia actual por producto/almacén), MovimientoInventario

**Compras:** SolicitudCompra, OrdenCompra, RecepcionCompra, FacturaProveedor

**Ventas:** Venta, VentaDetalle, VentaPago, CorteCaja

**Contabilidad:** CuentaCobrar, CuentaCobrarAbono, CuentaPagar, CuentaPagarPago

**CFDI 4.0:** CfdiCatalogo (catálogos SAT), CfdiConfiguracion, CfdiComplemento

**Comisiones:** ComisionesConfig, ComisionCalculada, ComisionesPago

**Promociones:** Promocion, PromocionProducto, PromocionCliente, PromocionPaquete

---

## 6. Frontend - Páginas y Rutas

| Ruta | Página | Descripción |
|------|--------|-------------|
| `/login` | LoginPage | Autenticación |
| `/` | DashboardPage | KPIs y gráficos ejecutivos |
| `/products` | ProductsPage | Catálogo de productos |
| `/products/:id` | ProductDetailPage | Detalle de producto |
| `/products/categories` | CategoriesPage | CRUD categorías (árbol jerárquico) |
| `/catalog/brands` | BrandsPage | CRUD marcas |
| `/catalog/units` | UnitsPage | CRUD unidades de medida |
| `/inventory` | InventoryPage | Existencias por almacén |
| `/inventory/movements` | MovementsPage | Historial de movimientos |
| `/sales` | SalesPage | POS (punto de venta) |
| `/purchases/orders` | PurchaseOrdersPage | Órdenes de compra |
| `/purchases/receive` | PurchaseReceivePage | Recepción de mercancía |
| `/clients` | ClientsPage | CRUD clientes |
| `/providers` | ProvidersPage | CRUD proveedores |
| `/accounts-receivable` | AccountsReceivablePage | Cuentas por cobrar |
| `/accounts-payable` | AccountsPayablePage | Cuentas por pagar |
| `/warehouses` | WarehousesPage | Almacenes |
| `/reports` | ReportsPage | Reportes |
| `/audit` | AuditPage | Auditoría |
| `/users` | UsersPage | Gestión de usuarios |
| `/cfdi` | CfdiPage | Facturación CFDI + configuración |
| `/commissions` | CommissionsPage | Comisiones + configuración |
| `/promotions` | PromotionsPage | CRUD promociones |

---

## 7. Cómo funciona

### 7.1 Autenticación
- Login vía `/auth/login` devuelve `accessToken` (8h) y `refreshToken` (7d)
- El frontend guarda tokens en `localStorage`
- Axios interceptor auto-refresca el token cuando expira (código 401)
- Cada petición requiere `Authorization: Bearer <token>`
- Los permisos se validan con guards `@Permissions('recurso.accion')`

### 7.2 Flujo de Ventas (POS)
1. El vendedor selecciona productos (búsqueda por código de barras o nombre)
2. El sistema consulta promociones activas y calcula descuentos automáticos
3. Se registra la venta con detalles, pagos y comisión del vendedor
4. Opcional: se timbra CFDI 4.0 (factura electrónica)
5. Si es crédito: se crea cuenta por cobrar
6. Se descuenta del inventario (movimiento de salida)

### 7.3 Flujo de Compras
1. Solicitud de compra (opcional, requiere aprobación)
2. Orden de compra contra proveedor
3. Recepción de mercancía (actualiza inventario + costos)
4. Factura del proveedor → cuenta por pagar

### 7.4 Facturación CFDI 4.0
- Usa configuración local (RFC emisor, serie, etc.)
- Timbra facturas contra ventas completadas
- Genera XML y lo almacena en `CfdiComplemento`
- Soporta cancelación con motivo

### 7.5 Comisiones
- Se configuran por vendedor (porcentaje sobre venta, utilidad o monto fijo)
- Se calculan por período (POST /commissions/calculate)
- Quedan como "pendientes" hasta que se pagan

---

## 8. Cómo iniciar el sistema

```bash
# 1. Backend (producción)
node backend/dist/main.js

# 2. Frontend (desarrollo)
npx --prefix frontend vite --host --port 5173

# O usar el script:
start_servers.cmd
```

**Accesos:**
- Frontend: http://localhost:5173
- Swagger API: http://localhost:3000/api/docs
- Login: usuario `admin` (la contraseña inicial la pone el seed; cámbiala al instalar)

---

## 9. Cómo hacer modificaciones

### 9.1 Nueva entidad en BD
1. Agregar modelo en `backend/prisma/schema.prisma`
2. `npx prisma generate` (actualiza tipos TypeScript)
3. `npx prisma db push` (crea tabla en PostgreSQL)
4. Crear módulo NestJS con `controller`, `service`, `module`, `dto/`
5. Agregar exports en `app.module.ts`

### 9.2 Nueva página frontend
1. Crear archivo en `frontend/src/pages/<modulo>/`
2. Agregar ruta en `frontend/src/App.tsx`
3. Agregar link en `frontend/src/components/layout/Sidebar.tsx`
4. Si requiere API, agregar función en `frontend/src/services/api.ts`

### 9.3 Nuevo endpoint
1. Agregar método en el controller correspondiente
2. Agregar decorador `@Permissions('recurso.accion')`
3. Implementar lógica en el service
4. Agregar función en `api.ts` del frontend

### 9.4 Estilos
- El frontend usa TailwindCSS con clases utilitarias
- Componentes reutilizables: `card`, `input-field`, `btn-primary`, `btn-secondary`, `badge-success`, `badge-danger`, `badge-warning`, `page-title`
- Ver `frontend/src/index.css` para definiciones

---

## 10. Convenciones de código

- **Backend:** NestJS estándar (controllers inyectan services, services inyectan Prisma)
- **Frontend:** componentes funcionales con hooks, React Query para datos, modales con overlay fijo
- **Permisos:** formato `'recurso.accion'` (ej: `'products.create'`, `'sales.read'`)
- **Migraciones de BD:** no usar `prisma migrate`, usar `prisma db push` + scripts SQL manuales
- **Errores:** `throw new NotFoundException()`, `BadRequestException`, `ConflictException` en backend
- **Respuestas paginadas:** `{ data, total, page, limit, totalPages }`

---

## 11. Credenciales por defecto

- **Admin:** usuario `admin`. La contraseña inicial la pone `backend/prisma/seed.ts`; cámbiala en cuanto instales.
- **Base de datos:** PostgreSQL en localhost:5432, database: erp_abarrotes

---

## 12. Notas para desarrolladores

- El backend compila con `npx nest build` (TypeScript → `dist/`)
- El frontend compila con `npm run build` (TypeScript + Vite → `dist/`)
- Los datos de semilla en `database/seed_test_data.sql` incluyen 50 productos, 20 marcas, 15 clientes, 10 proveedores
- El archivo `FASE1_ARQUITECTURA.md` contiene el diseño original detallado (C4, DDD, casos de uso)
- La app mobile Flutter está en `mobile/` (en desarrollo inicial)
