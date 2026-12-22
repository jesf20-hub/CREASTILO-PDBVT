# ERP Abarrotes — Contexto del Proyecto

> Generado: 2026-06-08 · **Actualizado: 2026-08-07**
> Proyecto: ERP para abarrotes al mayoreo (México) — ha crecido más allá del alcance original: ahora incluye CRM, e-commerce, contabilidad, BI/IA, workflow BPM y preparación multi-tenant (SaaS).
>
> ⚠️ Esta actualización se hizo por inspección directa del código (builds, conteo de módulos/tablas, lectura de servicios). Las secciones marcadas **[histórico 08/06]** vienen del documento original y **no fueron re-verificadas** en esta pasada — para confirmarlas hay que levantar los servidores y repetir las pruebas de API.

---

## 1. Stack Tecnológico

| Capa | Tecnología | Puerto | Ruta Base |
|------|-----------|--------|-----------|
| Backend | NestJS + Prisma + PostgreSQL | :3000 | `/api/v1` |
| Frontend Web | React + Vite + TailwindCSS + TanStack Query | :5173 | proxy a :3000 |
| Desktop | Electron + Inno Setup | — | `frontend/electron/` |
| Base de Datos (dev local) | PostgreSQL 18 | :5432 | `erp_abarrotes` |
| Base de Datos (Docker/CI) | PostgreSQL 16-alpine | :5432 | `erp_abarrotes` |

> Nota: `docker-compose.yml` y `.github/workflows/ci.yml` usan Postgres 16, mientras el entorno de desarrollo local usa Postgres 18 — vale la pena confirmar que el schema/seed se comporta igual en ambas versiones antes de depender de CI como fuente de verdad.

## 2. Estado Actual (verificado 2026-08-07)

### 2.1 Compilación
- **Backend**: ✅ `npm run build` — compila limpio, sin errores (verificado en esta sesión)
- **Frontend**: ✅ `npm run build` — Vite genera `frontend/dist/` con ~63 chunks lazy-loaded (verificado en esta sesión)

### 2.2 Escala real del sistema (creció significativamente desde la última revisión)
| Métrica | 2026-06-08 | 2026-08-07 |
|---|---|---|
| Modelos Prisma | 25+ | **84** |
| Módulos backend (`app.module.ts`) | ~30 | **44** |
| Páginas frontend | no medido | **63** |
| Secciones de sidebar | 5 | **6** (se agregó "POS PDV" como sección propia) |

### 2.3 Cobertura de tests — sigue siendo el punto más débil
- Backend: **2** archivos `.spec.ts` (Jest)
- Frontend: **1** archivo de test (Vitest)
- Para un sistema de 44 módulos / 84 tablas esto es un riesgo real, especialmente en módulos de dinero (ventas, CxC/CxP, comisiones, contabilidad). Sigue siendo la prioridad #4 del roadmap (sección 8).

### 2.4 Estado del repositorio
- `.env` correctamente en `.gitignore`, no está trackeado — sin fuga de secretos en el repo
- Git tiene **un solo commit** (`c3b2a52 "ERP Abarrotes v2.0 - Sistema completo"`) — no hay historial granular de cuándo se agregaron los módulos nuevos
- `backend/.env` no define credenciales para: SMTP/email, IA (OpenAI/Anthropic), Twilio/WhatsApp Business API, ni PAC de facturación (Facturapi) — ver sección 4 para el impacto de esto

### 2.5 Servidores y login **[histórico 08/06, no re-verificado]**
- Backend corriendo `node dist/src/main.js` en :3000, frontend servido desde el mismo puerto
- Acceso: `http://localhost:3000` — API `/api/v1`, Swagger `/api/docs`
- Login: usuarios `admin` y `vendedor` (contraseñas iniciales del seed; cambiarlas al instalar)

---

## 3. Estructura de navegación actual (6 secciones)

La sidebar (`frontend/src/components/layout/Sidebar.tsx`) ya no coincide con la de la sección 4 del documento anterior. Estructura real hoy:

### 🛒 POS PDV
Punto de Venta, Cortes de Caja, Cajas

### 🧾 Ventas
Historial, Pedidos (Pre-Venta), Rutas de Reparto, Remisiones, Facturación (facturas/cancelar), Clientes, CxC (cuentas/antigüedad/estado de cuenta), **CRM** (pipeline/actividades/recordatorios), **E-commerce**, Comisiones, Métodos Pago

### 📦 Comercialización e Inventarios
Productos (catálogo/precios masivos/categorías), Marcas, Unidades Medida, Inventarios (existencias/movimientos/traspasos/lotes), Almacenes, Promociones, Cotizaciones, Devoluciones

### ⚙️ Administración
Compras (órdenes/recepciones/solicitudes/**OCR facturas**), Proveedores, CxP, **Presupuestos**, Sucursales, **Tenants (SaaS)**, **Email**, **Workflow BPM**, Backup, **Carta Porte**, **Contabilidad** (cuentas/pólizas/balanza)

### 📊 Reportería (Dirección)
Dashboard, **Dashboard BI**, **Dashboard IA Predictiva**, Reportes, **Reportes Financieros**, Auditoría, CFDI 4.0

### 🔒 Seguridad y Configuración
Usuarios, Roles y Permisos, Configuración, **Seguridad (2FA)**, Mi Perfil

*(en negrita: lo que no existía o no estaba documentado en la versión anterior)*

---

## 4. Módulos nuevos desde la última revisión — con nivel de madurez real

Estos módulos existen en `backend/src/` y compilan, pero conviene entender qué tan "reales" son antes de presentarlos como funcionalidad terminada:

| Módulo | Tamaño (servicio) | Qué hace | Madurez |
|---|---|---|---|
| **CRM** | 205 líneas | Pipeline de oportunidades, actividades, recordatorios | Parece funcionalmente completo (CRUD + lógica de negocio) |
| **E-commerce** | 230 líneas | Gestión de órdenes de tienda en línea | Funcional a nivel backend; no vi conector con ninguna plataforma externa (Shopify/WooCommerce) — probablemente solo API propia |
| **POS PDV** | 488 líneas | Terminal de punto de venta (el módulo más grande del sistema) | Aparenta estar bien desarrollado |
| **Cajas** | 33 líneas | Gestión de cajas registradoras | Muy pequeño — revisar si está completo o es un stub |
| **Contabilidad (`contable`)** | 255 líneas | Cuentas contables, pólizas, balanza, centros de costo | Cobertura razonable de un módulo contable básico |
| **Carta Porte** | 84 líneas | Complemento CFDI de transporte (obligatorio SAT para traslado de mercancías) | Básico — confirmar que cumple el esquema vigente del SAT antes de usarlo en producción |
| **Presupuestos** | 81 líneas | Presupuestos y líneas de presupuesto por período | Básico |
| **Workflow BPM** | 163 líneas | Definición de workflows con pasos e instancias | Motor genérico simple, no un BPM engine completo |
| **Tenant** | 65 líneas | Modelos `Tenant`/`TenantSucursal` — base para multi-tenant SaaS | **Incipiente**: existe el modelo de datos y una página "Tenants (SaaS)", pero no confirma que el resto del sistema (auth, queries) esté filtrando por tenant de forma consistente — antes de vender esto como multi-tenant real, auditar que no haya fugas de datos entre tenants |
| **CFDI (Facturapi)** | — | Timbrado/cancelación de facturas vía PAC | ✅ **Implementación real completa** (`cfdi/facturapi.service.ts`) — llama a la API de Facturapi por HTTPS, con endpoints de configuración (`GET/PUT /cfdi/config`) y prueba de conexión (`GET /cfdi/test-pac`) ya expuestos en el controller. Solo falta que un admin capture una API Key real de Facturapi desde la UI (Configuración CFDI) — no requiere cambio de código. |
| **Notifications / Email** | — | Envío de facturas, recordatorios de pago y alertas de stock por email | ✅ **Actualizado 2026-08-07**: ahora usa `nodemailer` con SMTP real vía `SMTP_HOST/SMTP_USER/SMTP_PASS` (ver `.env.example`). Si no están configuradas, cae automáticamente a modo `DEV_LOG` (solo registra en log) — no falla. |
| **AI** | — | Endpoint de "chat" tipo asistente | ✅ **Actualizado 2026-08-07**: mantiene las reglas rápidas por palabras clave (deterministas, gratis) para preguntas frecuentes (ventas de hoy, mejor cliente, etc.), y si ninguna coincide, ahora consulta a **Claude (`claude-opus-5`)** vía `@anthropic-ai/sdk`, con un snapshot de métricas reales del negocio en el system prompt para que no invente cifras. Requiere `ANTHROPIC_API_KEY` en `.env` — sin ella, cae al mensaje de ayuda de antes. |
| **WhatsApp** | — | Envío de facturas, recordatorios, cotizaciones y alertas por WhatsApp | ✅ **Actualizado 2026-08-07**: usa el SDK de **Twilio** cuando `TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_WHATSAPP_FROM` están configuradas — envía el mensaje real. Sin esas variables, cae al modo anterior (genera un link `wa.me`, no envía nada). |
| **OCR** | — | Captura automática de facturas de proveedor (XML/PDF) | ✅ **Actualizado 2026-08-07**: se corrigió un bug real en la extracción de XML CFDI (el regex nunca capturaba los atributos RFC/Folio/Total — la extracción devolvía todo vacío, verificado y confirmado antes del fix). Se agregó extracción real de PDF con `pdf-parse` + heurísticas de regex sobre el texto (RFC, folio, total, UUID) — funciona bien con PDFs de formato estándar, es heurístico para formatos no estándar de cada proveedor. |

**Estado real a 2026-08-07**: los 5 módulos de "integraciones pendientes" señalados en la revisión anterior (CFDI, AI, WhatsApp, OCR, Email) ya tienen código de integración real, no solo simulaciones. Lo único que falta para que funcionen en producción son credenciales:
- `ANTHROPIC_API_KEY` (AI)
- `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_WHATSAPP_FROM` (WhatsApp)
- `SMTP_HOST` / `SMTP_USER` / `SMTP_PASS` (Email)
- API Key de Facturapi vía la UI de Configuración CFDI (no vía `.env`)

Ver `backend/.env.example` (nuevo) para la lista completa de variables, documentadas con su propósito. Todos los módulos tienen fallback seguro: si falta una credencial, degradan al comportamiento anterior (log/simulado) en vez de arrojar error.

---

## 5. Bugs Corregidos **[histórico 08/06]**

### 5.1 Permisos `config.*` vs `configuracion.*` (6 controladores)
- **Problema**: Los controladores usaban `@Permissions('config.read')` y `@Permissions('config.update')`, pero el seed crea permisos con nombre `configuracion.read`, `configuracion.update`, `backup.read`, `backup.update`, `commissions.update`
- **Archivos corregidos**: `metodos-pago`, `sucursales`, `configuracion`, `backup`, `commissions`, `cfdi` (controllers)

### 5.2 ReportsService — Fechas opcionales
- `new Date(undefined)` generaba "Invalid Date" cuando no se enviaban fechaInicio/fechaFin → condicional agregado en `reports.service.ts`

### 5.3 Routing — Suspense dentro de Routes (React Router v6)
- `<Suspense>` era hijo directo de `<Routes>`, inválido → movido a `Layout.tsx` envolviendo `<Outlet />`

### 5.4 API Wrapper — Interceptor axios
- Backend envuelve respuestas en `{ success, data }`, frontend esperaba `data` directa → interceptor en `frontend/src/services/api.ts`

### 5.5 Rutas `dist/` → `dist/src/`
- NestJS compila a `dist/src/main.js`, no `dist/main.js` → corregido en `package.json`, `electron/main.js`, `setup.iss`, `build-installer.ps1`

### 5.6 Otros
- **Backup**: `DATABASE_URL` mal formada → regex arreglado para URLs sin password
- **cortes.close**: permiso faltante en seed → agregado a `extraPermisos`
- **WebSocket bloqueado**: middleware SPA interceptaba `/socket.io` y `/notifications` → exclusión agregada en `main.ts`

### 5.7 Revisión de riesgo por módulo — **2026-08-07 (segunda sesión del día)**

Se revisaron los 44 módulos buscando huecos funcionales reales (no solo "falta pulir"). Se corrigieron los 4 hallazgos de mayor riesgo:

- **Bitácora de auditoría nunca se escribía**: el `AuditInterceptor` y el decorador `@Audit()` ya existían y estaban registrados globalmente (`common.module.ts`), pero ningún controlador usaba `@Audit(...)` — la tabla `auditoria` siempre estaba vacía. Se agregó `@Audit()` a ~15 endpoints sensibles (ventas, inventario, compras, usuarios, roles, CFDI, CxC/CxP, configuración, backup, cortes). De paso se corrigió que el interceptor guardaba `datosAnteriores` idéntico a `datosNuevos` (no era un diff real) y se agregó redacción de campos sensibles (`password`, `token`, `secret`, etc.) antes de persistir — ver `common/interceptors/audit.interceptor.ts`.
- **2FA roto en dos niveles**: (1) el TOTP casero generaba el secreto en hex pero la URL `otpauth://` esperaba base32 por estándar — ninguna app real (Google Authenticator/Authy) podía leer el QR; reemplazado por `otplib` en `common/utils/totp.util.ts`. (2) el login nunca verificaba 2FA aunque el usuario lo tuviera activado — se agregó el campo `totpToken` a `LoginDto` y el chequeo en `auth.service.ts` (responde `2FA_REQUIRED` si falta), con su paso correspondiente en `LoginPage.tsx`.
- **Backup sin restore ni automatización**: `backup.service.ts` solo creaba y listaba dumps. Se agregó `restoreBackup()` (vía `pg_restore --clean`), `deleteBackup()`, y un backup automático diario opcional (`@nestjs/schedule`, activable con `BACKUP_AUTO=true`, retención configurable con `BACKUP_RETENTION_DAYS`).
- **Bug real en comisiones por categoría**: `venta.detalles.some(async (d) => ...)` siempre devolvía `true` (un callback async retorna una Promise, que es truthy, sin esperar el resultado) — el filtro `aplicaCategoriaId` nunca excluía ninguna venta. Corregido en `commissions.service.ts` con una consulta batch de productos antes del filtro.

Tests de regresión agregados: `seguridad.service.spec.ts`, `commissions.service.spec.ts`, y casos nuevos en `auth.service.spec.ts` para el flujo de login con 2FA. Detalle completo en [`docs/vault/Decisiones/ADR-003-revision-riesgo-modulos.md`](docs/vault/Decisiones/ADR-003-revision-riesgo-modulos.md).

### 5.8 Segunda ronda del loop — **2026-08-07 (tras conectar TestSprite)**

Se encontraron y corrigieron dos problemas más graves de lo esperado al continuar con los huecos funcionales medios del roadmap:

- **`WorkflowController` y `NotificationsController` no tenían ningún guard de autenticación**: cualquiera, sin loguearse, podía crear/ejecutar/cancelar instancias de workflow (incluido el flujo de aprobación de compras) o disparar el envío de facturas/recordatorios/alertas por email para cualquier ID. Asegurados con el mismo patrón `JwtAuthGuard + PermissionsGuard + @Permissions(...)` del resto del backend.
- **Permisos usados en `@Permissions()` que nunca se sembraron** (un chequeo automatizado comparando el código contra `prisma/seed.ts` lo encontró): `tenant.controller.ts` usaba `admin.*` en vez de `tenant.*` — el módulo de Tenants (SaaS) era inalcanzable para todos, incluido ADMIN, y sus links en el sidebar (junto con Workflow BPM y Email) eran invisibles para cualquier usuario. `purchases.cancel`, `accounts_payable.payment` y `accounts_receivable.payment` tenían el mismo problema: nadie podía cancelar una orden de compra ni registrar un pago de CxC/CxP. Corregido agregando `tenant` a `recursos` y los 3 permisos sueltos a `extraPermisos` — el seed ahora crea 117 permisos (antes 108).
- **Funcionalidad agregada**: `workflow` gana creación de definiciones nuevas desde el admin (antes solo existía el workflow "Compra" sembrado); `reports` exporta ahora reportes financieros (income-statement/balance-sheet/cash-flow) y rentabilidad por cliente/rotación de inventario; `ecommerce` resuelve el almacén de la tienda dinámicamente en vez de asumir `almacenId: 1` fijo.
- **Hueco encontrado y documentado, sin corregir todavía**: `EmailPage.tsx` (frontend) llama a `GET /notifications/email/history`, `GET/PUT /notifications/email/config` y `POST /notifications/email/test` — ninguno existe en el backend. Los `.catch(() => [])` del frontend lo esconden en vez de fallar visiblemente.

Detalle completo en [`docs/vault/Decisiones/ADR-004-endpoints-sin-guardia-y-huecos-medios.md`](docs/vault/Decisiones/ADR-004-endpoints-sin-guardia-y-huecos-medios.md). Tests nuevos: `workflow.service.spec.ts`, `ecommerce.service.spec.ts` — 41 tests de backend en total (antes 32). Verificado además corriendo `npx prisma db seed` contra la BD real, no solo con Prisma mockeado.

### 5.9 Tercera ronda — **2026-08-10**

- **Catálogos SAT (`cfdi_catalogos`) nunca se sembraban**: `CfdiService.getCatalogo()` ya existía pero el endpoint siempre devolvía `[]`. Se sembró un subconjunto curado (35 registros: FORMA_PAGO, METODO_PAGO, REGIMEN_FISCAL, USO_CFDI, y un tipo nuevo CLAVE_UNIDAD) — **no es el catálogo oficial completo del SAT** (ese tiene miles de claves), es explícitamente un subconjunto de uso común.
- **Carta Porte gana validación real (parcial)**: `cp` (5 dígitos) y `placa` (formato) validados en el DTO; `unidad` de cada mercancía validado contra el catálogo CLAVE_UNIDAD recién sembrado, rechazando claves no reconocidas antes de guardar. Sigue sin validar la clave de producto/servicio — el modelo `Producto` no tiene ningún campo para guardarla.
- **Aislamiento multi-tenant: auditado a fondo, hallazgo más grave de lo que decía el roadmap**. No es que "no esté confirmado" — **no existe ningún mecanismo de aislamiento en ejecución**: `tenantId` solo vive en la tabla de unión `TenantSucursal`, `TenantService.resolveTenant()` nunca se invoca desde ningún guard/middleware, y ni siquiera hay aislamiento por sucursal en las lecturas (ej. `SalesService.findAll()` no filtra por la sucursal del usuario autenticado). El módulo `tenant` es hoy una pantalla de administración sin efecto real sobre qué datos ve cada usuario. No se implementó una solución porque requiere antes una decisión de producto (¿SaaS multi-cliente real, o el aislamiento que hace falta es más simple, por sucursal?) — ver [`docs/vault/Decisiones/ADR-005-catalogos-sat-y-tenant.md`](docs/vault/Decisiones/ADR-005-catalogos-sat-y-tenant.md).

Tests nuevos: `carta-porte.service.spec.ts` — 46 tests de backend en total (antes 41). Seed verificado contra la BD real.

### 5.10 Multi-tenant real — **2026-08-10 (mismo día, tras decisión del usuario)**

Ante el hallazgo de la sección 5.9, el usuario decidió implementar SaaS multi-tenant real (no quitar el módulo, no simplificar a "solo sucursal", no solo documentar). Se construyó:

- **`Usuario.tenantId`** (columna nueva, nullable — vía `prisma db push`, este proyecto no usa `prisma migrate`, confirmado en `.github/workflows/ci.yml`). Nullable a propósito: sin tenant asignado, el usuario ve todo igual que antes de este cambio — mismo patrón de fallback seguro que el resto de integraciones del proyecto.
- **`JwtStrategy`** ya volvía a consultar el usuario completo en cada request (para roles/permisos) — se aprovechó ese mismo round-trip para incluir `tenantId`, sin tocar el JWT.
- **`TenantScopeService`** nuevo (`common/services/`, global): resuelve sucursales/almacenes permitidos para un tenant, con `null` = sin restricción.
- **Aplicado a**: `sales` (findAll/findOne), `inventory` (getInventory/getMovements, con manejo de "almacén pedido fuera de alcance → responde vacío"), `purchases` (findAllOrders), `accounts-receivable` (vía relación a venta), `dashboard` (los 12 sub-cálculos, excepto CxP). `UsersPage.tsx` gana selector de tenant.
- **CxP (`accounts-payable`) se dejó explícitamente sin acotar**: `CuentaPagar` no tiene `sucursalId` propio y su única relación hacia una sucursal (vía orden de compra) es opcional — muchas facturas llegan por OCR sin OC. Filtrar por ahí escondería facturas legítimas. Documentado como limitación conocida, con test que lo confirma a propósito.

**Checklist de lo que falta** (identificado listando en el schema todos los modelos con `sucursalId`/`almacenId` no-nulo, no por suposición): `pedidos`, `cortes`, `cajas`, `cotizaciones`, remisiones, recepciones de compra, `reports`, `pospdv`, `ecommerce` (panel admin), `devoluciones`. El patrón para replicarlo está documentado y es mecánico, pero no automatizable a ciegas — cada módulo requiere confirmar primero qué campo usa.

Detalle completo en [`docs/vault/Decisiones/ADR-006-aislamiento-multi-tenant.md`](docs/vault/Decisiones/ADR-006-aislamiento-multi-tenant.md). Tests nuevos: `tenant-scope.service.spec.ts`, `inventory.service.spec.ts`, `dashboard.service.spec.ts`, más casos en `sales.service.spec.ts` — **65 tests de backend en total** (antes 46). Build y seed verificados contra la BD real.

### 5.11 Checklist de aislamiento multi-tenant completado — **2026-08-10 (mismo día, "continua")**

Se terminaron los 10 módulos que habían quedado pendientes en el checklist de la sección 5.10: `pedidos`, `cortes`, `cajas`, `cotizaciones`, remisiones/facturas (`sales/facturacion.service.ts`), `purchases` (findOrder), `reports` (8 métodos + el endpoint de exportación), `pospdv` (que resultó tener su propio flujo de corte de caja paralelo al módulo `cortes`, mismo modelo `CorteCaja`), y `devoluciones`.

Se evaluó también el panel admin de `ecommerce` (`getOrdenes`/`getOrden`) y se descartó acotarlo por la misma razón que CxP: `OrdenEcommerce.ventaId` es opcional — una orden existe como `PENDIENTE` antes de tener venta asociada, y filtrar por esa relación escondería exactamente las órdenes que un tenant necesita atender primero. Documentado como limitación de diseño, junto con CxP, ambas requieren agregar `sucursalId` directo a su modelo (migración de schema) para resolverse — pendiente, no urgente, en el roadmap.

**Aislamiento multi-tenant ahora cubre 13 módulos** (los 5 de la ronda anterior + estos 10, menos el que resultó no acotable). Tests nuevos: `cortes.service.spec.ts` (cubre el patrón "sucursalId explícito fuera de alcance" que se repite en `cajas`/`pospdv`) — **70 tests de backend en total** (antes 65). Build y seed verificados contra la BD real una vez más.

### 5.12 CxP y ecommerce admin resueltos — **2026-08-10 (mismo día, "si")**

Las dos excepciones que quedaron documentadas en 5.11 se resolvieron agregando la columna que faltaba en vez de seguir dependiendo de una relación opcional: `CuentaPagar.sucursalId` y `OrdenEcommerce.sucursalId` (ambas nullable — mismo criterio que `Usuario.tenantId`: registros existentes se quedan sin atribuir, invisibles para usuarios acotados por tenant pero no para usuarios sin tenant). Se pobló en los 3 puntos de creación: `purchases.service.ts::receive()` (desde `orden.sucursalId`), `ocr.service.ts::procesarFactura()` (desde `usuario.sucursalId`, ya que las facturas OCR no tienen orden de compra), y `ecommerce.service.ts::checkout()` (desde `almacen.sucursalId`, el mismo almacén dinámico de ADR-004).

**Bug real encontrado de paso**: al editar el bloque de creación de `CuentaPagar` en `purchases.service.ts::receive()`, se encontró que `facturaProveedorId: recepcion.id` usaba el id de `RecepcionCompra` en vez del de `FacturaProveedor` recién creada (el resultado de ese `create` nunca se capturaba en una variable) — en producción esto habría fallado por violación de FK, o peor, vinculado la CxP a la factura de otra recepción si los ids coincidían por casualidad. Corregido y cubierto con un test que usa ids deliberadamente distintos para que el bug, si regresa, falle de inmediato.

**Aislamiento multi-tenant ahora cubre 15 módulos, sin excepciones pendientes por diseño de datos.** Tests nuevos: `accounts-payable.service.spec.ts`, `purchases.service.spec.ts` (ninguno tenía tests antes, a pesar de mover dinero real) — **79 tests de backend en total** (antes 70). Detalle completo en [`docs/vault/Decisiones/ADR-007-cxp-y-ecommerce-aislados.md`](docs/vault/Decisiones/ADR-007-cxp-y-ecommerce-aislados.md). Build, tests y seed verificados contra Postgres real.

---

### 5.13 "Todos los pendientes accionables" — **2026-08-11**

El usuario pidió "todos" sobre la lista de pendientes del roadmap (12 puntos). Se separaron en 5 bloqueados por credenciales/infraestructura externa (CFDI, IA, WhatsApp/SMTP reales, servicio de Windows, HTTPS — ninguno se intentó) y ~10 ejecutables, cubiertos esta ronda:

- **CI nunca corría los tests**: el job `build-backend` compilaba, sembraba y construía Docker, pero no tenía ningún paso `npm test` — los 107 tests existentes (incluidos todos los de regresión de ADR-003 a ADR-007) nunca se ejecutaban en el pipeline. Corregido, más un job `e2e` nuevo con Playwright.
- **Rate limiting**: resultó que ya estaba implementado (`RateLimitGuard`), el roadmap tenía un error de documentación. Se le agregaron tests (0 antes).
- **Logging estructurado**: Winston + rotación diaria a `backend/logs/`.
- **Dashboard "IA Predictiva"** renombrado a "Tendencias y Proyecciones" — es regresión estadística, no un modelo entrenado.
- **Chequeo de permisos huérfanos** (el que encontró los endpoints inalcanzables de ADR-004) automatizado como test — corre en cada `npm test`.
- **EmailPage completo**: `EmailLog` (historial) + `EmailConfiguracion` (editable desde BD, prioridad sobre `.env`). Bug encontrado de paso: el campo `pass` no coincidía con ningún patrón de redacción en la bitácora de auditoría — una contraseña SMTP guardada desde la UI se habría escrito en texto plano. Corregido.
- **Carta Porte**: `Producto.claveProdServ` (8 dígitos, catálogo SAT) + validación — cierra el último hueco de ADR-005.
- **Backfill de `sucursalId`**: script idempotente (`prisma/backfill-sucursal.ts`), corrido contra la BD real — corrigió 1 registro de cada tipo (CxP, ecommerce) que habían quedado huérfanos de pruebas anteriores.
- **24 tests nuevos** en `products`, `price`, `clients`, `providers` — 131 tests de backend en total (antes 107), 23 suites (antes 19).
- **Electron**: `electron/icon.ico` era un placeholder de texto de 180 bytes, nunca reemplazado — corregido (361 KB, multi-resolución real). El empaquetado avanza pero se topa con un bloqueo genuino de permisos de Windows (`electron-builder` no puede extraer `winCodeSign` sin `SeCreateSymbolicLinkPrivilege`) — se resuelve activando Modo de Desarrollador o corriendo como Administrador, requiere una acción del usuario en el sistema.
- **Efecto secundario encontrado y corregido**: el intento de empaquetado dejó `release/win-unpacked/` con una copia de `backend/node_modules` — Vitest la recogía por error (tests de `bcrypt` fallando sin relación con el proyecto). Excluido en `vitest.config.ts` y `.gitignore`.
- **Docker**: no está instalado en este entorno, no se pudo ejecutar `docker build`. Se revisó el `Dockerfile` de todas formas y se encontró que era de una sola etapa, dependiente de que `dist/` ya existiera (solo "funcionaba" porque CI compilaba antes de construir la imagen) — reescrito a multi-stage, autosuficiente, pero **sin verificación end-to-end real**.

Detalle completo en [`docs/vault/Decisiones/ADR-008-todos-los-pendientes-accionables.md`](docs/vault/Decisiones/ADR-008-todos-los-pendientes-accionables.md).

---

## 6. Funcionalidad probada por módulo **[histórico 08/06 — no re-verificado en esta sesión]**

> Estas tablas documentan pruebas manuales hechas el 08/06. Dado el crecimiento del sistema desde entonces (sección 2.2, sección 4), **antes de confiar en esto hay que repetir las pruebas**, sobre todo para los módulos nuevos que no aparecen aquí (CRM, e-commerce, contabilidad, carta porte, presupuestos, workflow, tenant, AI, WhatsApp, OCR, email).

### 6.1 Comercialización e Inventarios — 35/36 endpoints OK (prueba de API)
CRUD Productos/Categorías/Marcas/Unidades, Inventario, Movimientos, Lotes/Caducidades, Almacenes, Promociones, Cotizaciones, Devoluciones, Importación CSV — todo ✅

### 6.2 Ventas (probado 08/06)
POS venta CONTADO (folio VT-202606-000002, $199.52), pagos[] (VT-202606-000004), venta CRÉDITO (VT-202606-000003, $336.40 con CxC), cancelación con reversión de inventario, devolución de cliente (DEV-26-000001), CxC, Comisiones ($0.70+$9.00), Cortes de Caja (#1: $500→$700, dif $0), Métodos Pago — todo ✅

### 6.3 Administración (probado 08/06)
Órdenes de Compra (OC-202606-000001, $5,104), aprobación, recepción de mercancía (con rechazos parciales), Solicitudes de Compra (aprobada y rechazada con motivo), Proveedores, CxP, Sucursales, Backup (234 KB) — todo ✅

### 6.4 Reportería
Dashboard, Reporte Inventarios/Ventas/Compras, Top Productos, Auditoría — ✅. CFDI 4.0: catálogos SAT ✅, pero timbrar/cancelar **requiere RFC + PAC real** (código de integración con Facturapi ya existe en `cfdi/facturapi.service.ts`, falta configurar credenciales)

### 6.5 Seguridad y Configuración
Auth (login/refresh/profile), Change Password, Logout All, CRUD Usuarios, CRUD Roles+Permisos, Configuración General — todo ✅. La pregunta abierta sobre 2FA (¿implementado o solo UI?) se resolvió el 2026-08-07: estaba roto en dos niveles (algoritmo TOTP incompatible con apps estándar + login no lo exigía nunca) — ver sección 5.7.

### 6.6 Endpoint sin probar
- **Backup**: ❌ (08/06) `DATABASE_URL` no configurada al momento de la prueba — ver fix en 5.6, revalidar

---

## 7. Roadmap (Próximos Pasos)

### Prioridad Alta - Producción
1. **CFDI**: configurar RFC + CSD + API Key real de Facturapi desde Configuración CFDI en la UI — el código ya existe
2. **Persistencia**: PM2 o NSSM como servicio Windows (arranque automático)
3. **HTTPS**: certificado SSL vía IIS reverse proxy o Let's Encrypt
4. ~~Integraciones reales pendientes~~ **✅ Resuelto 2026-08-07**: AI, WhatsApp, OCR y Email ya tienen código de integración real (ver sección 4) — solo falta cargar credenciales en `.env` (`ANTHROPIC_API_KEY`, `TWILIO_*`, `SMTP_*`) para que funcionen en producción

### Prioridad Media - Calidad
5. **Pruebas**: ampliar cobertura de Jest (2 tests) y Vitest (1 test) — sigue siendo crítico dado el tamaño actual del sistema
6. **Logging**: Winston/Pino con rotación a archivo
7. **Lazy Loading**: ya implementado en frontend (63 chunks separados) — revisar si falta en rutas nuevas
8. **Rate Limiting**: proteger endpoints de auth contra brute force
9. **Multi-tenant**: si el objetivo es SaaS real, auditar que `TenantModule` aísle datos correctamente entre tenants (sección 4)

### Prioridad Baja - Infraestructura
10. **Docker**: validar `docker-compose up --build` con los 44 módulos actuales (usa Postgres 16, dev local usa 18 — confirmar compatibilidad)
11. **Electron**: descargar binario y probar build desktop
12. **CI/CD**: el pipeline (`.github/workflows/ci.yml`) corre contra Postgres 16-alpine — confirmar que sigue pasando con el schema actual de 84 modelos

---

## 8. Comandos Útiles

```bash
# Desarrollo
cd backend && npm run start:dev    # Backend :3000
cd frontend && npm run dev          # Frontend :5173

# Build
cd backend && npm run build
cd frontend && npm run build

# Base de datos (PostgreSQL 18 local / 16 en Docker-CI)
cd backend
npx prisma generate
npx prisma db push --force-reset
npx prisma db seed
npx ts-node prisma/seed-data.ts

# Inicio rápido
.\start-erp.ps1           # Desarrollo (backend :3000 + frontend :5173)
.\start-production.ps1    # Producción (un solo puerto :3000)
.\start-production.ps1 -ForceRebuild   # Reconstruir antes de iniciar

# Health check (verificar que backend funciona)
curl http://localhost:3000/api/v1/health
```

## 9. Archivos Clave

| Archivo | Propósito |
|---------|-----------|
| `backend/prisma/schema.prisma` | Schema de BD completo (**84 modelos**) |
| `backend/prisma/seed.ts` | Seed principal (usuarios, roles, permisos, catálogos) |
| `backend/prisma/seed-data.ts` | Seed de datos (productos, clientes, proveedores) |
| `backend/src/app.module.ts` | Registro de los **44 módulos** del backend |
| `frontend/src/App.tsx` | Router principal |
| `frontend/src/components/layout/Sidebar.tsx` | Sidebar con **6 secciones** (ver sección 3) |
| `frontend/src/services/api.ts` | Axios interceptor (unwrap + refresh token) |
| `frontend/electron/main.js` | Entrypoint Electron |
| `backend/src/cfdi/facturapi.service.ts` | Integración real con PAC (Facturapi) — falta API Key vía UI (Configuración CFDI) |
| `backend/src/ai/ai.service.ts` | Reglas rápidas + fallback a Claude (`claude-opus-5`) — requiere `ANTHROPIC_API_KEY` |
| `backend/src/whatsapp/whatsapp.service.ts` | Envío real vía Twilio — requiere `TWILIO_*`; fallback a link `wa.me` |
| `backend/src/ocr/ocr.service.ts` | Parser de XML CFDI (bug corregido) + extracción de PDF con `pdf-parse` |
| `backend/src/notifications/email.service.ts` | Envío real vía SMTP (`nodemailer`) — requiere `SMTP_*`; fallback a `DEV_LOG` |
| `backend/.env.example` | Plantilla de variables de entorno, incluye las nuevas integraciones (nuevo 2026-08-07) |
| `installer/setup.iss` | Configuración Inno Setup |
| `scripts/build-installer.ps1` | Script build instalador |
| `docker-compose.yml` | Postgres 16 + Backend + Frontend |
| `.github/workflows/ci.yml` | CI/CD pipeline (Postgres 16-alpine) |
