# Testing

Ver también: [[Index]] · [[Modulos]] · [[Decisiones/ADR-002-estrategia-testing]]

Estado a 2026-08-11 — el proyecto empezó la sesión del 08-07 con **2 archivos de test en backend** y **1 en frontend**, prácticamente todos con un único `it('should be defined')`. Tras varias rondas de trabajo: **23 archivos de test en backend (131 tests)** y **1 en frontend + Playwright E2E**, y por primera vez **CI corre todo esto automáticamente** (antes tenía el paso de build pero nunca ejecutaba `npm test`, ver ADR-008). Sigue sin cerrar la brecha completa (`cfdi`, `crm`, `contable` y la mayoría de los 44 módulos siguen sin test propio), pero la infraestructura, los patrones y ahora también la ejecución automática ya están puestos.

## Backend — Jest (unitario, con Prisma mockeado)

```bash
cd backend && npm test
```

| Archivo | Qué cubre | Por qué se eligió |
|---|---|---|
| `src/auth/auth.service.spec.ts` | Login exitoso, credenciales inválidas, cuenta bloqueada, bloqueo tras 5 intentos fallidos, rotación de refresh token | Es la puerta de entrada de todo el sistema — un bug aquí afecta a todos los usuarios |
| `src/ocr/ocr.service.spec.ts` | Extracción de RFC/folio/total/UUID de un XML CFDI, reutilización de proveedor existente, caso sin datos suficientes | **Test de regresión directo** del bug de regex que se encontró y corrigió esta sesión (ver [[../../CONTEXTO.md|CONTEXTO.md]] §4) — si alguien vuelve a romper el regex, este test lo atrapa |
| `src/notifications/email.service.spec.ts` | Fallback DEV_LOG sin SMTP, envío real con SMTP mockeado, manejo de error de SMTP sin lanzar excepción, destinatario de alertas de stock | Cubre el comportamiento nuevo de fallback seguro que se agregó esta sesión |
| `src/sales/sales.service.spec.ts` | Smoke test (`should be defined`) — se corrigió una dependencia rota (`NotificationsGateway` no mockeado) que hacía fallar el test | Ventas es el módulo más grande y crítico (dinero real) — sigue pendiente ampliar su cobertura real, ver [[Roadmap]] |
| `src/seguridad/seguridad.service.spec.ts` | Secreto 2FA en base32 válido, QR con `otpauth://` correcto, activación diferida hasta el primer código válido, rechazo de código inválido | Regresión directa del bug de TOTP-en-hex — ver [[Decisiones/ADR-003-revision-riesgo-modulos]] |
| `src/commissions/commissions.service.spec.ts` | Filtro por categoría en cálculo de comisiones: excluye ventas sin producto de la categoría, incluye las que sí tienen | Regresión directa del bug `.some(async ...)` — ver [[Decisiones/ADR-003-revision-riesgo-modulos]] |
| `src/auth/auth.service.spec.ts` (ampliado) | + login con 2FA activado: rechaza sin token (`2FA_REQUIRED`), rechaza token inválido, acepta token válido | El login nunca había probado la ruta de 2FA porque nunca la implementaba — ver ADR-003 |
| `src/workflow/workflow.service.spec.ts` | `createWorkflow`: nombre requerido, al menos un paso, nombre duplicado, pasos ordenados correctamente; `setWorkflowActivo` | Cubre la funcionalidad nueva de esta ronda — ver [[Decisiones/ADR-004-endpoints-sin-guardia-y-huecos-medios]] |
| `src/ecommerce/ecommerce.service.spec.ts` | Resolución dinámica de almacén: usa el `PRINCIPAL` activo, cae a cualquier activo si no hay, rechaza si no hay ninguno | Regresión directa del `almacenId: 1` hardcodeado — ver ADR-004 |
| `src/carta-porte/carta-porte.service.spec.ts` | Rechaza clave de unidad no reconocida, acepta una válida, usa H87 por defecto, rechaza CFDI inexistente o ya con carta porte | Cubre la validación contra catálogo SAT agregada esta ronda — ver [[Decisiones/ADR-005-catalogos-sat-y-tenant]] |
| `src/common/services/tenant-scope.service.spec.ts` | `getSucursalIdsForTenant`/`getAlmacenIdsForTenant`: sin tenant devuelve null, con tenant resuelve sucursales/almacenes, tenant sin sucursales no bloquea; `applyScope` | Servicio central del aislamiento multi-tenant — ver [[Decisiones/ADR-006-aislamiento-multi-tenant]] |
| `src/sales/sales.service.spec.ts` (ampliado) | + aislamiento: sin tenant no restringe, con tenant filtra por sucursal, `findOne` no encuentra ventas fuera del alcance | Regresión del hallazgo de ADR-005/006 |
| `src/inventory/inventory.service.spec.ts` | Aislamiento por almacén, incluido el caso "se pide un almacén fuera del alcance del tenant → responde vacío, no filtra por el ajeno" | Nuevo — el módulo no tenía ningún test antes |
| `src/dashboard/dashboard.service.spec.ts` | Aislamiento en ventas/inventario del dashboard; confirma que CxP se queda **a propósito** sin acotar (limitación documentada, no bug) | Nuevo — el módulo no tenía ningún test antes |
| `src/cortes/cortes.service.spec.ts` | Aislamiento en `findAll`/`findCurrent`, incluido el patrón "sucursalId explícito fuera de alcance → vacío/null" que se repite en `cajas` y `pospdv` | Nuevo — cubre el patrón más propenso a error de la segunda tanda del checklist de [[Decisiones/ADR-006-aislamiento-multi-tenant]] |
| `src/accounts-payable/accounts-payable.service.spec.ts` | Aislamiento por tenant en CxP, ahora posible tras agregarle `sucursalId` | Nuevo — el módulo no tenía ningún test antes — ver [[Decisiones/ADR-007-cxp-y-ecommerce-aislados]] |
| `src/purchases/purchases.service.spec.ts` | Regresión del bug de FK en `receive()` (usaba el id de la recepción en vez del de la factura) con ids deliberadamente distintos; atribución de `sucursalId` desde la orden de compra | Nuevo — el módulo no tenía ningún test antes, a pesar de mover dinero real |
| `src/common/guards/rate-limit.guard.spec.ts` | Límite por IP+endpoint, independencia entre IPs/endpoints, bloqueo global tras 100 intentos/15min | Nuevo — el guard ya existía y funcionaba pero no tenía ningún test |
| `src/common/logger/winston.config.spec.ts` | Nivel por defecto según `NODE_ENV`, `LOG_LEVEL` explícito gana, 3 transports configurados | Nuevo — cubre la config de logging agregada en ADR-008 |
| `src/common/permissions-consistency.spec.ts` | Compara cada `@Permissions()` del código contra lo sembrado en `prisma/seed.ts` — automatiza el chequeo manual que encontró los endpoints inalcanzables de ADR-004 | Nuevo — corre en cada `npm test`, ya no depende de acordarse de correrlo a mano |
| `src/common/interceptors/audit.interceptor.spec.ts` | `redact()`: campos `pass`/`pwd` (el bug real encontrado), `password`/`token`/`secret` y variantes, recursión en objetos/arrays anidados | Nuevo — regresión directa del bug de la contraseña SMTP sin redactar |
| `src/notifications/email.service.spec.ts` (ampliado) | + `getConfig`/`updateConfig` (origen BD/ENV/NINGUNO, nunca expone la contraseña, invalida caché del transporter), `sendTest`, `getHistory`, registro en `EmailLog` de cada envío | Cubre la funcionalidad nueva de ADR-008 |
| `src/carta-porte/carta-porte.service.spec.ts` (ampliado) | + validación de `claveProdServ`: rechaza producto sin clave capturada, acepta si la tiene, no valida mercancías sin `productoId` | Regresión de ADR-008 |
| `src/products/products.service.spec.ts` | `create`: rechaza código duplicado, calcula `utilidadMenudeo`/`utilidadMayoreo`/`utilidadDistribuidor` correctamente (incluido el caso `precioCompra=0` sin dividir entre cero); `update`: 404 si no existe | Nuevo — el módulo no tenía ningún test antes |
| `src/products/price.service.spec.ts` | Actualización masiva de precios: porcentaje/fijo × aumentar/disminuir/establecer, clamp en 0 al disminuir, rechazo si no hay productos que coincidan | Nuevo — lógica de negocio real sin cobertura previa |
| `src/clients/clients.service.spec.ts` | `create` (código duplicado), `update` (404), `importCsv` (fila por fila, acumula errores sin abortar, código autogenerado si falta) | Nuevo — el módulo no tenía ningún test antes |
| `src/providers/providers.service.spec.ts` | `create` valida código Y RFC por separado (a diferencia de `clients`, que solo valida código); `importCsv` | Nuevo — el módulo no tenía ningún test antes |
| `src/agentes/*.spec.ts` (10 archivos) | Reglas de cálculo, los tres agentes, el flujo completo con Requisiciones y Órdenes (`flujo.spec.ts`), el motor (cola, reintentos, pausa, rescate), la API con tenant, la IA, la semilla y las fronteras (ningún agente escribe `APROBADA`) | Nuevo — ver [[Decisiones/ADR-017-fase-7-agentes]]. Los candados y la concurrencia no se ven con Prisma simulado: se comprobaron en PostgreSQL |
| `src/products/resurtido.service.spec.ts`, `src/common/utils/proveedor-preferido.spec.ts`, `src/purchases/auto-po.service.spec.ts` | Captura de proveedores y mínimos (validación, tenant, sucursal con servidor propio) y la regla «gana el más barato entre los preferidos» en Compras y en las OC automáticas | Nuevo — ver [[Decisiones/ADR-018-resurtido]]. En el frontend, `src/pages/products/Resurtido.test.tsx` y `src/pages/purchases/PurchaseReceivePage.test.tsx` |

**Patrón usado**: mockear `PrismaService` con `jest.fn()` por método, nunca tocar una base de datos real — así los tests corren en segundos y no dependen de datos sembrados.

## Frontend — Vitest (componentes) + Playwright (E2E)

```bash
cd frontend
npm test              # Vitest — componentes aislados
npx playwright install  # una sola vez, descarga navegadores
npm run test:e2e       # Playwright — flujo completo en navegador real
```

| Herramienta | Qué prueba | Requiere |
|---|---|---|
| Vitest (`src/**/*.test.tsx`) | Componentes React aislados (ej. `Skeleton.test.tsx`) | Nada — corre en jsdom |
| Playwright (`e2e/login.spec.ts`) | Flujo de login end-to-end en un navegador real: credenciales correctas, incorrectas, validación de formulario vacío, redirección de rutas protegidas | **Backend en `:3000` corriendo con la BD sembrada** (`npx prisma db seed`) — Playwright levanta el frontend solo, no el backend |

`playwright.config.ts` está configurado para levantar automáticamente `npm run dev` si el frontend no está corriendo — pero el backend hay que arrancarlo aparte (`cd backend && npm run start:dev`).

## CI (`.github/workflows/ci.yml`)

El pipeline ya corre Postgres 16-alpine + `npm test` del backend. **Pendiente**: agregar el job de Playwright E2E al CI (necesita backend + frontend + seed corriendo en el runner) y el `npm test` de Vitest del frontend, que actualmente no está en el workflow.

## Con MCP activado

Si activaste el MCP de Playwright o TestSprite (ver [[../../MCP_SETUP.md|MCP_SETUP.md]]), puedes pedirme que explore la app interactivamente y genere casos de prueba nuevos a partir de lo que encuentre — útil para los módulos marcados como "no re-verificados" en [[Integraciones]] y [[Modulos]].
