# ERP Abarrotes — Contexto del Proyecto

> Generado: 2026-06-08
> Proyecto: ERP para abarrotes al mayoreo (México)

---

## 1. Stack Tecnológico

| Capa | Tecnología | Puerto | Ruta Base |
|------|-----------|--------|-----------|
| Backend | NestJS + Prisma + PostgreSQL | :3000 | `/api/v1` |
| Frontend Web | React + Vite + TailwindCSS + TanStack Query | :5173 | proxy a :3000 |
| Desktop | Electron + Inno Setup | — | `frontend/electron/` |
| Base de Datos | PostgreSQL 18 | :5432 | `erp_abarrotes` |

## 2. Estado Actual

### 2.1 Compilación
- **Backend**: ✅ `npm run build` — compila a `dist/src/main.js` (NestJS usa `baseUrl: "./"` + paths alias)
- **Frontend**: ✅ `npm run build` — Vite genera `frontend/dist/`

### 2.2 Base de Datos
- **Schema**: 25+ tablas vía Prisma ORM
- **PostgreSQL 18**: No soporta `SERIAL` — se usa `prisma db push --force-reset` para recrear
- **Seed principal** (`prisma seed`): crea admin/vendedor, roles (ADMIN/VENDEDOR), 100 permisos, catálogos (unidades, categorías, métodos pago), sucursal Matriz, almacén Principal
- **Seed de datos** (`prisma/seed-data.ts`): 14 productos con inventario, 10 marcas, 8 categorías, 5 clientes, 5 proveedores

### 2.3 Servidores
- **Backend**: ✅ corriendo `node dist/src/main.js` en :3000
- **Frontend**: ✅ servido desde el backend en :3000 (single port production - Express static + SPA fallback)
- **Acceso**: `http://localhost:3000` (sistema, API `/api/v1`, Swagger `/api/docs`)
- **Login funcional**: admin / Admin123! | vendedor / Vendedor1!

### 2.4 Pruebas de API — 35/36 Endpoints OK

| Módulo | Endpoints | Resultado |
|--------|-----------|-----------|
| **Comercialización e Inventarios** | products, categories, brands, units, inventory, movements, warehouses, promotions, cotizaciones, devoluciones | ✅ 10/10 |
| **Ventas** | metodos-pago, sales, clients, CxC, aging, commissions, pending, cortes | ✅ 8/8 |
| **Administración** | sucursales, orders, requisitions, providers, CxP | ✅ 5/5 |
| **Administración** | backup | ❌ DATABASE_URL no configurada |
| **Reportería** | dashboard, reports/inventory, reports/sales, reports/purchases, reports/top-products, audit, cfdi | ✅ 7/7 |
| **Seguridad y Config** | profile, configuracion, users, roles, permisos | ✅ 5/5 |

---

## 3. Bugs Corregidos

### 3.1 Permisos `config.*` vs `configuracion.*` (6 controladores)
- **Problema**: Los controladores usaban `@Permissions('config.read')` y `@Permissions('config.update')`, pero el seed crea permisos con nombre `configuracion.read`, `configuracion.update`, `backup.read`, `backup.update`, `commissions.update`
- **Archivos corregidos**:
  - `backend/src/metodos-pago/metodos-pago.controller.ts`
  - `backend/src/sucursales/sucursales.controller.ts`
  - `backend/src/configuracion/configuracion.controller.ts`
  - `backend/src/backup/backup.controller.ts`
  - `backend/src/commissions/commissions.controller.ts`
  - `backend/src/cfdi/cfdi.controller.ts`

### 3.2 ReportsService — Fechas opcionales
- **Problema**: `new Date(undefined)` generaba "Invalid Date" cuando no se enviaban fechaInicio/fechaFin
- **Archivo corregido**: `backend/src/reports/reports.service.ts`
- **Fix**: Condicional `if (query.fechaInicio || query.fechaFin)` antes de construir el filtro

### 3.3 Routing — Suspense dentro de Routes (React Router v6)
- **Problema**: `<Suspense>` era hijo directo de `<Routes>`, inválido en React Router v6
- **Archivo corregido**: `frontend/src/App.tsx` → movido a `frontend/src/components/layout/Layout.tsx` envolviendo `<Outlet />`

### 3.4 API Wrapper — Interceptor axios
- **Problema**: Backend envuelve todas las respuestas en `{ success, data }`, pero el frontend esperaba `data` directa
- **Archivo corregido**: `frontend/src/services/api.ts`
- **Fix**: Response interceptor que desenvuelve `data` automáticamente

### 3.5 Rutas `dist/` → `dist/src/`
- **Problema**: NestJS compila a `dist/src/main.js`, no `dist/main.js`
- **Archivos corregidos**:
  - `backend/package.json` → `start:prod`
  - `frontend/electron/main.js`
  - `installer/setup.iss`
  - `scripts/build-installer.ps1`

---

## 4. Sidebar — Nueva estructura (5 secciones)

### 📦 Comercialización e Inventarios
- Productos → Catálogo, Categorías
- Marcas, Unidades Medida
- Inventarios → Existencias, Movimientos, Lotes
- Almacenes, Promociones, Cotizaciones, Devoluciones

### 💰 Ventas
- POS, Clientes
- CxC → Cuentas, Antigüedad
- Comisiones, Métodos Pago, Cortes de Caja

### ⚙️ Administración
- Compras → Órdenes, Recepciones, Solicitudes
- Proveedores, CxP, Sucursales, Backup

### 📊 Reportería (Dirección)
- Dashboard, Reportes, Auditoría, CFDI 4.0

### 🔒 Seguridad y Configuración
- Usuarios, Roles y Permisos, Configuración

---

## 5. Funcionalidad por Módulo

### 5.1 Comercialización e Inventarios
| Funcionalidad | Status | Pendiente |
|--------------|--------|-----------|
| CRUD Productos | ✅ | — |
| CRUD Categorías | ✅ | — |
| CRUD Marcas | ✅ | — |
| CRUD Unidades Medida | ✅ | — |
| Consulta Inventario | ✅ | — |
| Movimientos Inventario | ✅ | — |
| Lotes/Caducidades | ✅ | — |
| CRUD Almacenes | ✅ | — |
| CRUD Promociones | ✅ | — |
| CRUD Cotizaciones | ✅ | — |
| CRUD Devoluciones | ✅ | — |
| Importación CSV Productos | ✅ | 3 productos importados desde archivo CSV con 0 errores |

### 5.2 Ventas (probado 08/06)
| Funcionalidad | Status | Detalle |
|--------------|--------|---------|
| POS (crear venta CONTADO) | ✅ | Folio VT-202606-000002: 3 Cocas 2L + 5 Cocas 600ml = $199.52, pago EFECTIVO $200, cambio $0.48 |
| POS (formato pagos[]) | ✅ | VT-202606-000004: nuevo DTO con array pagos en lugar de metodoPagoId+montoRecibido |
| POS (crear venta CREDITO) | ✅ | Folio VT-202606-000003: 10 Cocas 2L = $336.40, saldo cliente actualizado $336.40, CxC creada |
| Cancelar venta | ✅ | Folio VT-202606-000002 cancelado, inventario restituido (3+5 unidades devueltas) |
| Devolución de cliente | ✅ | DEV-26-000001: 3 Cocas 2L devueltas ($100.92), inventario restituido 210→213 |
| CRUD Clientes | ✅ | — |
| CxC (cuentas, antigüedad) | ✅ | 1 cuenta creada por venta crédito |
| Comisiones | ✅ | Config 10% utilidad → 2 comisiones calculadas y pagadas ($0.70 + $9.00) |
| Cortes de Caja | ✅ | Corte #1: abierto ($500) → venta de $200 → cerrado ($700, dif $0). Seed fix: `cortes.close` agregado a extraPermisos |
| Métodos Pago | ✅ | — |

### 5.3 Administración (probado 08/06)
| Funcionalidad | Status | Detalle |
|--------------|--------|---------|
| Órdenes de Compra | ✅ | OC-202606-000001: 100 Cocas 2L + 200 Cocas 600ml = $5,104 |
| Aprobar orden | ✅ | Estatus PENDIENTE_APROBACION → APROBADA |
| Recibir mercancía | ✅ | 100+195 aceptados, 5 rechazados. Inventario actualizado (P1: 210, P2: 395) |
| Solicitudes Compra | ✅ | SOL-2026-0001: crear BORRADOR → PENDIENTE → APROBADA |
| Solicitudes Compra | ✅ | SOL-2026-0002: crear BORRADOR → PENDIENTE → RECHAZADA (con motivo) |
| CRUD Proveedores | ✅ | — |
| CxP | ✅ | — |
| CRUD Sucursales | ✅ | — |
| Backup | ✅ | pg_dump detectado (PostgreSQL 18), regex arreglado para URLs sin password. Backup creado: 234 KB |

### 5.4 Reportería
| Funcionalidad | Status | Pendiente |
|--------------|--------|-----------|
| Dashboard (KPIs) | ✅ | — |
| Reporte Inventarios | ✅ | — |
| Reporte Ventas | ✅ | — |
| Reporte Compras | ✅ | — |
| Top Productos | ✅ | — |
| Auditoría | ✅ | — |
| CFDI 4.0 (catálogos SAT) | ✅ | Timbrar/Cancelar: requiere RFC + PAC real |

### 5.5 Seguridad y Configuración
| Funcionalidad | Status | Pendiente |
|--------------|--------|-----------|
| Auth (login, refresh, profile) | ✅ | — |
| Change Password | ✅ | Admin123! → Admin123!new → restaurado. Contraseña incorrecta correctamente rechazada |
| Logout All | ✅ | Todas las sesiones cerradas, token anterior invalidado |
| CRUD Usuarios | ✅ | — |
| CRUD Roles + Permisos | ✅ | — |
| Configuración General | ✅ | — |

---

## 6. Bugs Corregidos Recientemente
- **Backup**: `DATABASE_URL mal formada` → regex arreglado para URLs sin password. pg_dump detectado (PostgreSQL 18). Backup funcional: 234 KB
- **cortes.close**: Permiso faltante en seed → agregado a `extraPermisos` en `seed.ts`
- **WebSocket bloqueado**: Middleware SPA interceptaba `/socket.io` y `/notifications` → exclusion agregada en `main.ts`

## 7. Proximos Pasos (Roadmap)

### Prioridad Alta - Produccion
1. **CFDI**: Configurar RFC + CSD + PAC para timbrar facturas
2. **Persistencia**: Configurar PM2 o NSSM como servicio Windows (arranque automatico)
3. **HTTPS**: Certificado SSL via IIS reverse proxy o letsencrypt

### Prioridad Media - Calidad
4. **Pruebas**: Ampliar cobertura de Jest (2 tests) y Vitest (2 tests)
5. **Logging**: Winston/Pino con rotacion a archivo
6. **Lazy Loading**: Code splitting por ruta en frontend
7. **Rate Limiting**: Proteger endpoints de auth contra brute force

### Prioridad Baja - Infraestructura
8. **Docker**: Validar `docker-compose up --build`
9. **Electron**: Descargar binario y probar build desktop
10. **CI/CD**: Ejecutar pipeline de GitHub Actions

---

## 8. Comandos Útiles

```bash
# Desarrollo
cd backend && npm run start:dev    # Backend :3000
cd frontend && npm run dev          # Frontend :5173

# Build
cd backend && npm run build
cd frontend && npm run build

# Base de datos (PostgreSQL 18)
cd backend
npx prisma generate
npx prisma db push --force-reset
npx prisma db seed
npx ts-node prisma/seed-data.ts

# Inicio rápido
.\start-erp.ps1           # Desarrollo (backend :3000 + frontend :5173)
.\start-production.ps1    # Produccion (un solo puerto :3000)
.\start-production.ps1 -ForceRebuild   # Reconstruir antes de iniciar

# Health check (verificar que backend funciona)
curl http://localhost:3000/api/v1/health
```

## 9. Archivos Clave

| Archivo | Propósito |
|---------|-----------|
| `backend/prisma/schema.prisma` | Schema de BD completo (25+ tablas) |
| `backend/prisma/seed.ts` | Seed principal (usuarios, roles, permisos, catálogos) |
| `backend/prisma/seed-data.ts` | Seed de datos (productos, clientes, proveedores) |
| `frontend/src/App.tsx` | Router principal con 35 rutas |
| `frontend/src/components/layout/Sidebar.tsx` | Sidebar con 5 secciones |
| `frontend/src/services/api.ts` | Axios interceptor (unwrap + refresh token) |
| `frontend/electron/main.js` | Entrypoint Electron |
| `installer/setup.iss` | Configuración Inno Setup |
| `scripts/build-installer.ps1` | Script build instalador |
| `docker-compose.yml` | Postgres + Backend + Frontend |
| `.github/workflows/ci.yml` | CI/CD pipeline |
