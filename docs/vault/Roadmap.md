# Roadmap

Ver también: [[Index]] · [[Integraciones]] · [[Testing]]

Consolidado desde `CONTEXTO.md` §7 más lo que quedó pendiente de esta sesión (2026-08-07).

## Prioridad alta

- [x] ~~Bitácora de auditoría nunca se escribía~~ **Resuelto 2026-08-07** — ver [[Decisiones/ADR-003-revision-riesgo-modulos]]
- [x] ~~2FA con algoritmo incompatible y no exigido en login~~ **Resuelto 2026-08-07**
- [x] ~~Backup sin restore ni automatización~~ **Resuelto 2026-08-07**
- [x] ~~Bug de filtro por categoría en comisiones~~ **Resuelto 2026-08-07**

### Bloqueados — necesitan algo que no es código (revisado 2026-08-11, sigue igual)

- [ ] **CFDI**: capturar RFC + CSD + API Key real de Facturapi desde Configuración CFDI (código ya listo, ver [[Integraciones]])
- [ ] **Credenciales de integraciones**: cargar `ANTHROPIC_API_KEY`, `TWILIO_*`, `SMTP_*` en `.env` para que AI/WhatsApp dejen de degradar a modo simulado (Email ya se puede configurar desde la UI, ver ADR-008, pero sigue necesitando una cuenta SMTP real)
- [ ] **Persistencia**: PM2 o NSSM como servicio Windows
- [ ] **HTTPS**: certificado SSL vía IIS reverse proxy o Let's Encrypt

## Prioridad media — Calidad

- [x] ~~Workflow sin creación de definiciones nuevas~~ **Resuelto 2026-08-07** — ver [[Decisiones/ADR-004-endpoints-sin-guardia-y-huecos-medios]]
- [x] ~~Reportes financieros no exportables~~ **Resuelto 2026-08-07**
- [x] ~~Ecommerce con `almacenId` fijo en 1~~ **Resuelto 2026-08-07**
- [x] ~~`WorkflowController`/`NotificationsController` sin ningún guard de autenticación~~ **Resuelto 2026-08-07**
- [x] ~~Permisos usados en código pero nunca sembrados (`tenant`/`purchases.cancel`/pagos CxC-CxP inalcanzables para todos)~~ **Resuelto 2026-08-07**
- [x] ~~`EmailPage.tsx` llama a 3 endpoints que no existen~~ **Resuelto 2026-08-11** — `EmailLog` + `EmailConfiguracion` (editable desde BD, con prioridad sobre `.env`) — ver [[Decisiones/ADR-008-todos-los-pendientes-accionables]]
- [x] ~~Ampliar cobertura de tests~~ **Avanzado 2026-08-11** — `products`, `price`, `clients`, `providers` ganaron tests (131 tests backend, antes 107). Sigue habiendo módulos sin cubrir (`cfdi`, `crm`, `contable`, y la mayoría de los 44 en general) — no es "completo", es mejor que antes
- [x] ~~Agregar Playwright E2E al pipeline de CI~~ **Resuelto 2026-08-11** — job `e2e` nuevo en `ci.yml`
- [x] ~~Agregar `npm test` (Vitest) del frontend al CI~~ **Resuelto 2026-08-11**
- [x] ~~Logging estructurado~~ **Resuelto 2026-08-11** — Winston + rotación diaria, ver [[Decisiones/ADR-008-todos-los-pendientes-accionables]]
- [x] ~~Rate limiting en endpoints de auth~~ **Resulta que ya estaba implementado** (`RateLimitGuard` + `@RateLimit()` en login/refresh/forgot-password/reset-password, con bloqueo global por IP tras 100 intentos/15min) — error de documentación en versiones anteriores de este roadmap, no un pendiente real. Se le agregó `rate-limit.guard.spec.ts` (0 tests antes) — **Limitación real que sí sigue pendiente**: el store es un `Map` en memoria, se resetea al reiniciar el proceso y no se comparte entre instancias si algún día se corre con más de un worker/réplica — para eso hace falta Redis u otro store compartido
- [x] ~~Aislamiento multi-tenant inexistente~~ **Implementado por completo 2026-08-10** (`TenantScopeService`, `Usuario.tenantId`), aplicado a **15 módulos** — ver [[Decisiones/ADR-006-aislamiento-multi-tenant]] y [[Decisiones/ADR-007-cxp-y-ecommerce-aislados]]. Sin excepciones pendientes por diseño de datos
- [x] ~~Carta Porte: sin validación de catálogos SAT~~ **Resuelto 2026-08-11** — CP/placa por formato, clave de unidad contra catálogo sembrado, y ahora también clave de producto/servicio (`Producto.claveProdServ`, 8 dígitos) — ver [[Decisiones/ADR-008-todos-los-pendientes-accionables]]. Lo único que sigue dependiendo del usuario: capturar la clave real en cada producto, eso es dato, no código
- [x] ~~Dashboard "IA predictiva"~~ **Resuelto 2026-08-11** — renombrado a "Tendencias y Proyecciones" en sidebar/página/Swagger, con nota explícita de que es regresión estadística, no un modelo entrenado
- [x] ~~Repetir periódicamente el chequeo de permisos huérfanos~~ **Resuelto 2026-08-11** — automatizado como `permissions-consistency.spec.ts`, corre en cada `npm test`
- [x] ~~Aislamiento de CxP y ecommerce (panel admin)~~ **Resuelto 2026-08-10** — ver [[Decisiones/ADR-007-cxp-y-ecommerce-aislados]]
- [x] ~~Backfill de `sucursalId`~~ **Resuelto 2026-08-11** — `prisma/backfill-sucursal.ts`, corrido contra la BD real (1 registro de cada tipo corregido)

## Prioridad baja — Infraestructura

- [x] ~~Docker sin poder probarse~~ **Resuelto 2026-09-11** — ver [[Decisiones/ADR-009-docker-verificado]]. Instalaste Docker Desktop, se corrió `docker build`/`docker compose up` de verdad contra ambos compose files y se encontraron **3 bugs reales** que la revisión sin Docker no pudo atrapar:
  1. `node:20-alpine` (Alpine 3.23) trae OpenSSL 3.x, no 1.1 — Prisma no detectaba la versión y generaba el engine para 1.1.x (inexistente en la imagen), tronando con `P1010`/`libssl.so.1.1: No such file`. Fix: `binaryTargets = ["native", "linux-musl-openssl-3.0.x"]` en `schema.prisma` + `apk add openssl` en el Dockerfile.
  2. Contra una BD nueva (volumen vacío), el backend se caía por completo al arrancar (`Exited 1`) — módulos con `onModuleInit` que leen tablas (p.ej. `WorkflowModule`) lanzaban `P2021 table does not exist` sin que nada hubiera aplicado el schema antes. Esto significa que el job `docker-compose-test` de CI **nunca había pasado realmente** (solo se validó el YAML, nunca se ejecutó). Fix: `backend/docker-entrypoint.sh` corre `prisma db push --skip-generate` antes de arrancar; `prisma`/`ts-node`/`typescript` se movieron de `devDependencies` a `dependencies` para que sobrevivan el `npm ci --only=production`.
  3. (bonus, encontrado replicando el smoke test exacto de `docker-compose-test`) `docker-compose.prod.yml` monta el frontend en `/app/frontend/dist`, pero `main.ts` calculaba la ruta con `../../../frontend/dist` desde `__dirname`, que en el contenedor resuelve a `/frontend/dist` (fuera de `/app`) — 500 en `GET /`. Fix: `FRONTEND_DIST_PATH` como env var opcional, con el cálculo relativo de siempre como fallback (sigue funcionando igual en desarrollo local).
  
  Verificado end-to-end: `docker compose up` (dev, 3 servicios) y `docker compose -f docker-compose.prod.yml up` (prod, 2 servicios) ambos sanos, `/api/v1/health` y `/` responden 200, 131 tests de Jest siguen pasando tras los cambios en `package.json`.
- [x] ~~Build de Electron bloqueado por permisos de Windows~~ **Resuelto 2026-09-11** — activaste el Modo de Desarrollador de Windows, `electron-builder` ya extrae `winCodeSign` sin error y genera `ERP Abarrotes.exe` completo en `frontend/release/win-unpacked/`. Firma de código se omite por falta de certificado (esperado, no es un bloqueo). De paso se encontraron y corrigieron 2 cosas más:
  - `electron/icon.ico` era un placeholder de texto de 180 bytes — corregido, 361 KB multi-resolución
  - El empaquetado excluía `backend/.env` de `extraResources` a propósito (son secretos) — sin él, el backend interno del `.exe` no tiene `DATABASE_URL`/`JWT_SECRET` y no arranca. Decisión tomada contigo: se agregó `.env` al filtro de `extraResources` porque esta app la corres tú mismo en tu propia máquina, no se va a distribuir a terceros con sus propias credenciales — si eso cambia algún día, hay que reemplazarlo por una pantalla de configuración de primer arranque en vez de bundlear secretos
  - **Sin verificar visualmente**: no pude confirmar que la ventana de la app realmente se abra y pinte, lanzándola desde esta terminal automatizada — el proceso no deja rastro (ni puerto 3000 abierto, ni proceso persistente), consistente con que un GUI nativo de Windows no siempre puede inicializarse igual desde un shell no interactivo. Falta que tú abras `ERP Abarrotes.exe` con doble clic desde el escritorio para confirmarlo de verdad
- [x] ~~Confirmar que el pipeline de CI sigue pasando~~ — no se pudo ejecutar en GitHub Actions real (solo se validó la sintaxis YAML localmente al momento de escribirlo), y de hecho **no habría pasado**: el job `docker-compose-test` tenía los 2 bugs de arriba sin detectar. Ya corregidos y verificados con Docker real — ver arriba

## Herramientas — esta sesión (2026-08-07)

- [x] MCP_SETUP.md con instrucciones para Postgres, GitHub, Playwright, TestSprite, Graphiti
- [x] Vault de documentación tipo Obsidian (este)
- [x] Diagramas de arquitectura y ER embebidos en [[Arquitectura]] y [[Base-de-Datos]]
- [x] Tests reales para auth, OCR (regresión), email — ver [[Testing]]
- [x] Playwright configurado para E2E
- [x] Skills de proyecto para operaciones comunes — ver `.claude/skills/` en la raíz del repo
- [ ] Tú: ejecutar los comandos de [[../../MCP_SETUP.md|MCP_SETUP.md]] para activar los MCP que quieras usar

## Revisión de riesgo por módulo — 2026-08-07 (segunda sesión)

- [x] Bitácora de auditoría activada en endpoints sensibles — ver [[Decisiones/ADR-003-revision-riesgo-modulos]]
- [x] 2FA corregido (algoritmo + enforcement en login)
- [x] Backup: restore + automatización opcional
- [x] Bug de comisiones por categoría corregido
- [x] Tests de regresión para los 4 — 32 tests de backend (antes 21)

## Ronda 2 — 2026-08-07 (continuación, tras conectar TestSprite)

- [x] `WorkflowController`/`NotificationsController` asegurados (no tenían ningún guard) — ver [[Decisiones/ADR-004-endpoints-sin-guardia-y-huecos-medios]]
- [x] Workflow: creación de definiciones nuevas desde el admin + UI conectada
- [x] Reportes financieros exportables (income-statement/balance-sheet/cash-flow/client-profitability/inventory-rotation)
- [x] Ecommerce: almacén resuelto dinámicamente en vez de `almacenId: 1` fijo
- [x] 3 permisos usados en código pero nunca sembrados (`tenant.*`, `purchases.cancel`, pagos CxC/CxP) — corregidos, 117 permisos en seed (antes 108)
- [x] Sidebar: 3 links (Tenants/Workflow/Email) que eran invisibles para todos por el mismo bug de permisos
- [x] 41 tests de backend (antes 32) — nuevos: `workflow.service.spec.ts`, `ecommerce.service.spec.ts`

## Ronda "todos" — 2026-08-11

- [x] CI: se descubrió que `npm test` nunca corría en `build-backend` — corregido, más job `e2e` con Playwright y test de Vitest en `build-frontend`
- [x] Rate limiting: ya existía, se documentó y se le agregaron tests
- [x] Logging estructurado (Winston + rotación diaria)
- [x] Dashboard renombrado (sin "IA" donde no hay IA)
- [x] Chequeo de permisos huérfanos automatizado como test
- [x] EmailPage completo: `EmailLog`, `EmailConfiguracion` editable desde BD, endpoint de prueba
- [x] Bug encontrado de paso: contraseña SMTP sin redactar en la bitácora de auditoría (`pass` no coincidía con `password` como substring)
- [x] Carta Porte: `Producto.claveProdServ` + validación
- [x] Backfill de `sucursalId` para CxP/ecommerce históricos, corrido contra la BD real
- [x] 24 tests nuevos en `products`/`price`/`clients`/`providers` (131 tests backend en total)
- [x] Ícono de Electron roto (placeholder de 180 bytes) encontrado y corregido
- [x] Bug encontrado de paso: `release/` (artefacto de Electron) hacía que Vitest recogiera tests de `bcrypt` dentro de `node_modules` copiado — excluido
- [x] Dockerfile reescrito a multi-stage (antes dependía de un `dist/` pre-existente) — sin poder verificar con Docker real
- [ ] Sigue bloqueado: Docker (no instalado aquí), empaquetado de Electron (permisos de Windows), y los 5 pendientes que necesitan credenciales/infra externa

## Fase 7: agentes por departamento — 2026-12-23

Decisiones y límites en [[Decisiones/ADR-017-fase-7-agentes]].

- [x] Almacén, Compras y Finanzas preparan el resurtido solos; una persona autoriza desde el mapa
- [x] Prueba de punta a punta sobre una copia desechable de la base
- [x] Recepción de compras: usa el IVA de cada renglón de la orden
- [x] El servidor exige el motivo al cancelar una orden de compra
- [x] Pantalla Resurtido: proveedores (varios preferidos), costo, punto de reorden y existencia máxima de cada producto — ver [[Decisiones/ADR-018-resurtido]]
- [ ] Formulario para dar de alta un proveedor (hoy sólo por CSV u OCR)
- [ ] Bitácora de auditoría de Resurtido: hoy sólo guarda el producto, no el proveedor ni el almacén
- [ ] Recepción de compras: no recibir órdenes sin autorizar, revisar la sucursal y dejar `RECIBIDA_PARCIAL` si faltó mercancía
- [ ] "Generar OC Automáticas": descontar lo que viene en camino y poder aprobar sus borradores
- [ ] Contar en Finanzas la mercancía recibida sin factura
- [ ] Probar los agentes con Claude (falta `ANTHROPIC_API_KEY`)
- [ ] Avisos en tiempo real: la web busca siempre `localhost:3000` (`useRealtimeNotifications.ts`), así que no llegan en otra computadora ni con otro puerto
- [ ] Menú lateral en pantallas chicas: a 390 px tapa el contenido de todas las páginas
- [ ] Agente de Ventas (hoy el nodo sale gris, "Sin agente todavía")
