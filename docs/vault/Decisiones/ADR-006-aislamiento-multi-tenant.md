# ADR-006 — Aislamiento multi-tenant real (implementación, no solo diagnóstico)

Ver también: [[../Index]] · [[../Roadmap]] · [[../Modulos]] · [[Decisiones/ADR-005-catalogos-sat-y-tenant]]

**Fecha**: 2026-08-10
**Estado**: Mecanismo implementado y probado. Aplicado a los módulos de mayor valor de negocio (ventas, inventario, compras, CxC, dashboard). **No aplicado a los 44 módulos** — ver checklist al final.

## Contexto

[[ADR-005-catalogos-sat-y-tenant]] encontró que el aislamiento multi-tenant no existía en ningún punto del sistema. Al preguntarle al usuario qué hacer con eso, la respuesta fue: implementar SaaS multi-tenant real, no solo documentarlo ni quitar el módulo.

## Decisión de diseño

### El modelo de datos ya sugería el mecanismo correcto — se reutilizó en vez de rediseñar

`Tenant` ↔ `TenantSucursal` ↔ `Sucursal` ya existía. La pieza que faltaba era: (1) cómo saber a qué tenant pertenece el usuario autenticado, y (2) cómo traducir "tenant X" a "estas sucursales/almacenes" en cada query.

- **(1)** Se agregó `tenantId Int?` a `Usuario` (migración vía `prisma db push` — este proyecto no usa `prisma migrate`, solo `db push` + seed, confirmado en `.github/workflows/ci.yml`). Es **nullable a propósito**: un usuario sin tenant asignado no tiene ninguna restricción — se comporta exactamente igual que antes de este cambio. Esto sigue la misma filosofía de fallback seguro que el resto de las integraciones opcionales del proyecto (ver [[ADR-001-integraciones-reales]]).
- **(2)** `JwtStrategy.validate()` ya volvía a consultar el usuario completo desde la BD en cada request (para roles/permisos) — se aprovechó ese mismo round-trip para incluir `tenantId` en `req.user`, sin tocar el payload del JWT ni añadir una consulta extra.
- Nuevo `TenantScopeService` (en `common/services/`, exportado desde el `CommonModule` global): `getSucursalIdsForTenant(tenantId)` y `getAlmacenIdsForTenant(tenantId)` devuelven `null` (= sin restricción) o el arreglo de ids permitidos. `applyScope(where, ids, campo)` es el helper de una línea que cada servicio usa para añadir el filtro a su `where` de Prisma existente.

### Por qué `null` significa "sin restricción" y no "bloquear todo"

La alternativa (usuario sin tenant = no ve nada) habría roto instantáneamente cualquier instalación existente — incluidos `admin`/`vendedor` del seed, que no tienen tenant. Igual que con las integraciones opcionales: si no configuraste el mecanismo nuevo, el sistema se comporta como si no existiera, no como si estuviera bloqueado.

### Por qué algunos módulos NO se pudieron acotar de forma confiable

`CuentaPagar` (Cuentas por Pagar) no tiene `sucursalId` propio, y su único camino hacia una sucursal es a través de `FacturaProveedor.ordenCompraId`, que es **opcional** — muchas facturas de proveedor se capturan por OCR sin pasar por una orden de compra. Filtrar por esa relación habría escondido facturas legítimas del tenant que no tienen OC asociada — un bug de falso negativo, peor que no filtrar. Se dejó **explícitamente sin acotar**, documentado en el código (`dashboard.service.ts`, método `getCxpTotal`) y cubierto por un test que confirma que es un comportamiento a propósito, no un olvido.

## Qué quedó aplicado en esta ronda

| Módulo | Qué se acotó | Campo usado |
|---|---|---|
| `sales` | `findAll()`, `findOne()` | `Venta.sucursalId` |
| `inventory` | `getInventory()`, `getMovements()` — con manejo especial: si se pide un `almacenId` fuera del alcance del tenant, responde vacío en vez de filtrar por el almacén ajeno | `Inventario.almacenId` / `MovimientoInventario.almacenId` |
| `purchases` | `findAllOrders()` | `OrdenCompra.sucursalId` |
| `accounts-receivable` | `findAll()` — vía relación `venta.sucursalId` (CxC no tiene sucursalId propio, pero `ventaId` es obligatorio, a diferencia de CxP) | `Venta.sucursalId` (relación) |
| `dashboard` | Los 12 sub-cálculos de `getDashboard()` (ventas del día/mes, inventario valorizado, productos agotados/reorden, CxC, top productos, lotes por caducar, alertas, últimas ventas) — **excepto CxP**, ver arriba | mixto |
| `users` | `CreateUserDto`/`UpdateUserDto` ganan `tenantId`; `UsersPage.tsx` tiene selector de tenant | — |

**19 tests nuevos** (`tenant-scope.service.spec.ts`, más casos en `sales`/`inventory`/`dashboard` .spec.ts) — 65 tests de backend en total (antes 46). Todos verifican explícitamente ambos casos: sin tenant (comportamiento intacto) y con tenant (filtro aplicado).

## Checklist — completado el mismo día (segunda tanda, tras "continua")

Se identificaron listando en el schema todos los modelos con `sucursalId`/`almacenId` no-nulo (`grep` dirigido, no una suposición). Los 10 quedaron resueltos, cada uno con la misma verificación de build+test que el resto de la sesión:

- [x] `pedidos` — `Pedido.sucursalId`, `findAll()`/`findOne()`
- [x] `cortes` — `CorteCaja.sucursalId`, `findAll()`/`findCurrent()` (con test nuevo, `cortes.service.spec.ts`)
- [x] `cajas` — `Caja.sucursalId`, `findAll()`/`findOne()`
- [x] `cotizaciones` — `Cotizacion.sucursalId`, `findAll()`/`findOne()`
- [x] `sales/facturacion.service.ts` (remisiones y facturas) — `Remision.sucursalId` directo; `CfdiComplemento` vía relación a `venta.sucursalId`
- [x] `purchases` — `findOrder()` (recepciones no necesitaban scoping propio: solo se acceden anidadas dentro de la OC, que ya está acotada)
- [x] `reports` — los 8 métodos con filtro propio (`inventoryReport`, `salesReport`, `purchasesReport`, `topProducts`, `clientProfitability`, `inventoryRotation`, `salesByCategory`, `monthlySales`) y el endpoint `export/:type` que los envuelve. **No se tocaron** `incomeStatement`/`balanceSheet`/`cashFlow`: son estados financieros de la contabilidad de la entidad legal completa, no naturalmente particionables por sucursal — mezclar esos dos conceptos habría sido un error de modelado, no una mejora
- [x] `pospdv` — tiene su propio flujo de corte de caja paralelo a `cortes` (mismo modelo `CorteCaja`, controlador distinto) — `listarCortes()`, `corteActual()`, `reporteX()` acotados igual
- [x] `devoluciones` — vía relación a `venta.sucursalId`, mismo patrón que CxC
- [x] `ecommerce` (panel admin, `getOrdenes()`/`getOrden()`) — **evaluado y descartado por la misma razón que CxP**: `OrdenEcommerce.ventaId` es opcional (una orden empieza `PENDIENTE` sin venta asociada hasta que se confirma) y no tiene `sucursalId` propio. Filtrar por la relación escondería exactamente las órdenes pendientes que un tenant necesita ver primero. El catálogo público ya resuelve el almacén dinámicamente (ver [[ADR-004-endpoints-sin-guardia-y-huecos-medios]]), pero el panel admin de órdenes queda sin acotar — documentado, no es un olvido

El patrón replicado en los 10 fue siempre el mismo: inyectar `TenantScopeService`, resolver `sucursalIds`/`almacenIds` con el `tenantId` del usuario autenticado (`@CurrentUser('tenantId')` en el controlador), y `applyScope(where, ids)` antes de la consulta — o, cuando el endpoint recibe un `sucursalId`/`almacenId` explícito por parámetro (como `cortes.findCurrent`, `cajas.findOne`, `pospdv.reporteX`), verificar que esté dentro del alcance del tenant antes de usarlo, devolviendo vacío/null en vez de filtrar por algo ajeno.

## Lo que sigue sin poder acotarse — por diseño de datos, no por pendiente

Dos casos quedan **intencionalmente** sin aislamiento, documentados en el código con la razón exacta:

- **`accounts-payable` (CxP)**: `CuentaPagar` no tiene `sucursalId` propio, y su único camino hacia una sucursal (`FacturaProveedor.ordenCompraId`) es opcional.
- **`ecommerce` panel admin**: `OrdenEcommerce.ventaId` es opcional por el mismo motivo — la orden existe antes de tener venta.

Resolverlos de verdad requeriría agregar `sucursalId` directamente a `CuentaPagar` y a `OrdenEcommerce` (migración de schema) — no es un ajuste de query, es una decisión de modelo de datos que vale la pena tomar aparte, no de pasada.

## Consecuencias

- **65 → 70 tests de backend** en esta tanda (`cortes.service.spec.ts` nuevo); el resto de módulos se verificó con build limpio + los tests ya existentes de `TenantScopeService`, que cubren la lógica central compartida
- Los usuarios existentes (`admin`, `vendedor` del seed) no tienen `tenantId` — sin cambio de comportamiento hasta que alguien les asigne uno desde `UsersPage`
- Crear un tenant real requiere: crear el `Tenant`, vincularle sucursales (`TenantsPage`, ya existía), y asignar `tenantId` a los usuarios que deban quedar acotados a él
- **El aislamiento multi-tenant ahora cubre prácticamente todos los módulos con datos por sucursal/almacén**, con dos excepciones documentadas y justificadas (CxP, panel admin de ecommerce) en vez de dejadas como huecos silenciosos. Antes de promocionar "multi-tenant completo" ante un cliente real, esas dos excepciones deben resolverse con el cambio de schema correspondiente.
