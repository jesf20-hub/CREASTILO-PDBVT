# ADR-004 — Dos controladores sin autenticación + huecos funcionales medios

Ver también: [[../Index]] · [[../Roadmap]] · [[../Modulos]] · [[Decisiones/ADR-003-revision-riesgo-modulos]]

**Fecha**: 2026-08-07
**Estado**: Implementado

## Contexto

Continuación del loop de revisión por módulo (ver [[ADR-003-revision-riesgo-modulos]]). Al empezar a trabajar en `workflow` (agregar creación de workflows desde el admin, un hueco funcional ya identificado en el roadmap), se encontró algo más grave al leer el controlador: **`WorkflowController` no tenía `@UseGuards(JwtAuthGuard, ...)` en absoluto**. Un `grep` de los 60 controladores del backend confirmó un segundo caso idéntico: `NotificationsController` (`/notifications/email/*`).

No hay un guard global (`APP_GUARD`) en este proyecto — la autenticación es opt-in por controlador vía `@UseGuards(JwtAuthGuard, PermissionsGuard)`. Eso es una decisión de arquitectura razonable, pero significa que **olvidar el decorador dos veces es indistinguible de "endpoint público a propósito"** hasta que alguien lo revisa a mano. `health.controller.ts` es el único caso legítimo de ausencia de guard (health check estándar).

## Decisión

1. **Asegurar ambos controladores** con el mismo patrón que el resto del backend: `JwtAuthGuard` + `PermissionsGuard` + `@Permissions('recurso.accion')` por endpoint + `@Audit(...)` en las mutaciones. Se agregaron los recursos `workflow` y `notifications` al arreglo `recursos` de `prisma/seed.ts` para que sus permisos existan y se asignen al rol ADMIN automáticamente (confirmado corriendo `npx prisma db seed` contra la BD real: 110 permisos, antes 108).
2. **Workflow gana creación de definiciones nuevas**: `createWorkflow()` valida nombre único y al menos un paso, ordena los pasos por `orden`, y expone `setWorkflowActivo()` para activar/desactivar. El frontend (`WorkflowPage.tsx`) gana una pestaña "Definiciones" con un formulario de pasos dinámico, y se conectó el botón "Nueva Instancia" que ya existía en la UI pero no hacía nada.
3. **Ecommerce: almacén resuelto dinámicamente, no hardcodeado**: `almacenId: 1` y `sucursalId: 1` aparecían en 4 lugares de `ecommerce.service.ts`, asumiendo que el almacén/sucursal con ID 1 siempre sería el de la tienda en línea. Se agregó `getAlmacenTienda()`: busca un almacén `activo` con `tipo: 'PRINCIPAL'`, y si no existe cae a cualquier almacén activo (ordenado por `id`). Se prefirió esto sobre agregar un campo nuevo a `ConfiguracionGeneral` (que habría requerido una migración de Prisma) — el campo `Almacen.tipo` ya existente cubre la necesidad sin tocar el schema.
4. **Reportes financieros ahora exportables**: `GET /reports/export/:type` solo cubría `inventory`/`sales`/`top-products`. Se agregaron los casos `income-statement`, `balance-sheet`, `cash-flow` (aplanando las secciones anidadas — `ingresos.cuentas`, `activo.cuentas`, etc. — a filas con una columna `seccion`/`tipo`) y `client-profitability`/`inventory-rotation` (ya eran arrays planos). El frontend (`ReportesFinancieros.tsx`) gana el botón de exportar en Estado de Resultados y Balance General, reutilizando el `ExportButton` que ya existía en el proyecto pero no se usaba en ningún lado.

## Por qué no se tocó `carta-porte` ni el aislamiento de `tenant` en esta ronda

Ambos siguen pendientes en [[../Roadmap]] a propósito:
- **Carta Porte** necesita datos de catálogos SAT reales (claves de producto/servicio, claves de unidad, colonias por CP) que no están en el repo — implementarlo bien requiere decidir la fuente de esos catálogos (¿tabla propia sembrada, o consulta a un servicio externo del SAT?), lo cual es una decisión de producto, no solo código.
- **Aislamiento de `tenant`** implica auditar los `where` de decenas de servicios para confirmar que filtran por tenant consistentemente — es un cambio transversal grande que merece su propia sesión dedicada, no un ítem más de esta ronda.

## El hallazgo que apareció al hacer esa pregunta: permisos usados pero nunca sembrados

La pregunta del párrafo anterior ("¿hay endpoints con un nombre de permiso que no existe en el seed?") se respondió con un script rápido: comparar cada string usado en `@Permissions(...)` de los 60 controladores contra el conjunto de permisos que `prisma/seed.ts` realmente crea. El resultado fue **peor que el problema original** — no eran controladores sin guard, eran permisos fantasma que hacían el endpoint inalcanzable **para todos, incluido ADMIN**:

| Permiso usado | Dónde | Efecto real |
|---|---|---|
| `admin.read/create/update/delete` | `tenant.controller.ts` (los 7 endpoints) | Todo el módulo de Tenants (SaaS) era invisible en el sidebar y devolvía 403 a cualquiera — el recurso se llamaba `admin` pero el seed nunca generó ese recurso, solo `configuracion` |
| `purchases.cancel` | `purchases.controller.ts` → cancelar OC | Nadie podía cancelar una orden de compra, ni el admin |
| `accounts_payable.payment` | registrar pago a proveedor | Nadie podía registrar un pago de CxP |
| `accounts_receivable.payment` | registrar abono de cliente | Nadie podía registrar un abono de CxC — **dos funciones de dinero real, bloqueadas** |

El caso de `tenant` era doble: además del nombre de recurso equivocado en el backend, `Sidebar.tsx` (frontend) usaba el mismo `admin.read` inventado para decidir si mostrar los links de **Tenants, Email y Workflow BPM** — los tres estaban ocultos de la navegación para cualquier usuario, ADMIN incluido, aunque alguien conociera la URL directa.

### Corrección

- `tenant.controller.ts`: `admin.*` → `tenant.*` (nombre de recurso consistente con el resto del backend)
- `Sidebar.tsx`: los 3 links corregidos a sus permisos reales (`tenant.read`, `workflow.read`, `notifications.create`)
- `prisma/seed.ts`: se agregó `tenant` a `recursos` (genera `tenant.read/create/update/delete`) y `purchases.cancel`/`accounts_payable.payment`/`accounts_receivable.payment` a `extraPermisos`
- Verificado corriendo `npx prisma db seed` contra Postgres local: 117 permisos (antes 108), todos asignados a ADMIN

### Hallazgo adicional sin resolver — anotado, no corregido esta ronda

Al revisar `EmailPage.tsx` (frontend) para decidir qué permiso ponerle en el sidebar, se encontró que llama a `GET /notifications/email/history`, `GET/PUT /notifications/email/config` y `POST /notifications/email/test` — **ninguno de esos tres endpoints existe en el backend** (`notifications.controller.ts` solo tiene `invoice/:id`, `reminder/:id`, `low-stock/:id`). Los `.catch(() => [])` en el frontend absorben el error silenciosamente, así que la pantalla se ve vacía en vez de romperse — pero la configuración SMTP desde la UI y el historial de envíos son funcionalidad que aparenta existir y no existe. Requiere: un modelo `EmailLog` nuevo (migración de Prisma) y decidir si la config SMTP vive en `.env` (como hoy, ver [[ADR-001-integraciones-reales]]) o se vuelve editable desde BD — es una decisión de diseño, no solo completar código, así que queda en [[../Roadmap]] para su propia sesión.

## Consecuencias

- 41 tests de backend (antes 32) — nuevos: `workflow.service.spec.ts`, `ecommerce.service.spec.ts`
- `prisma/seed.ts`: **117 permisos** (antes 108) tras agregar `workflow`, `notifications`, `tenant` a `recursos` y 3 permisos sueltos a `extraPermisos`
- Verificado corriendo el seed real contra Postgres local dos veces (antes y después del segundo hallazgo), no solo con Prisma mockeado
- El método de detección (comparar `@Permissions()` usados vs. permisos sembrados con un script de una sola pasada) vale la pena repetirlo periódicamente — es barato y encontró 3 funciones de negocio completamente bloqueadas que ningún test manual habría atrapado (porque "no aparece en mi menú" se lee como "no tengo permiso todavía", no como "está roto")
