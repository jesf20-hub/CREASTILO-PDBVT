# ADR-007 — CxP y ecommerce ganan `sucursalId` propio; bug de FK encontrado de paso

Ver también: [[../Index]] · [[../Roadmap]] · [[Decisiones/ADR-006-aislamiento-multi-tenant]]

**Fecha**: 2026-08-10
**Estado**: Implementado

## Contexto

[[ADR-006-aislamiento-multi-tenant]] dejó dos excepciones documentadas y sin resolver: `accounts-payable` (CxP) y el panel admin de `ecommerce`, ambos porque su único camino hacia una sucursal era una relación **opcional** (`FacturaProveedor.ordenCompraId` y `OrdenEcommerce.ventaId` respectivamente). El usuario pidió resolverlas.

## Decisión

Agregar la columna que faltaba en vez de seguir dependiendo de una relación opcional:

- `CuentaPagar.sucursalId` (nullable, `prisma db push` — este proyecto no usa `prisma migrate`)
- `OrdenEcommerce.sucursalId` (nullable, mismo mecanismo)

Nullable a propósito, mismo criterio que `Usuario.tenantId` en ADR-006: los registros existentes (creados antes de esta columna) se quedan sin atribuir. Por diseño, eso los vuelve **invisibles para usuarios acotados por un tenant** (el filtro `sucursalId: { in: [...] }` de Prisma no matchea `null`) pero siguen visibles para usuarios sin tenant — el mismo patrón de "fail closed solo donde ya activaste el mecanismo nuevo" del resto del proyecto.

### De dónde sale el valor en cada punto de creación

| Modelo | Dónde se crea | De dónde sale `sucursalId` |
|---|---|---|
| `CuentaPagar` | `purchases.service.ts` → `receive()` (factura ligada a una OC) | `orden.sucursalId` — la orden de compra ya lo tiene |
| `CuentaPagar` | `ocr.service.ts` → `procesarFactura()` (factura capturada por OCR, sin OC) | `usuario.sucursalId` — se atribuye a la sucursal del usuario que sube el archivo, no hay otra señal disponible en ese flujo |
| `OrdenEcommerce` | `ecommerce.service.ts` → `checkout()` | `almacen.sucursalId` — el mismo almacén de la tienda que `getAlmacenTienda()` ya resolvía dinámicamente desde [[ADR-004-endpoints-sin-guardia-y-huecos-medios]] |

### Bug real encontrado al tocar `purchases.service.ts::receive()`

Al editar el bloque de creación de `CuentaPagar` para agregarle `sucursalId`, se encontró que `facturaProveedorId: recepcion.id` usaba el id de `RecepcionCompra` (la recepción de mercancía), **no** el de `FacturaProveedor` que se acababa de crear tres líneas arriba — porque el resultado de ese `create` nunca se capturaba en una variable. `RecepcionCompra` y `FacturaProveedor` son tablas independientes con sus propios autoincrementales. En producción esto habría:

- Fallado por violación de FK si los ids no coincidían (`facturaProveedorId` tiene `@relation` a `FacturaProveedor.id`), o
- Vinculado silenciosamente la CxP a la factura de **otra** recepción si los ids coincidían por casualidad

Corregido capturando el `create` en una variable (`const factura = await tx.facturaProveedor.create(...)`) y usando `factura.id`. Cubierto por un test de regresión explícito en `purchases.service.spec.ts` que usa ids deliberadamente distintos (`recepcion.id: 999` vs. `factura.id: 555`) para que el bug, si regresara, falle el test de inmediato en vez de pasar por coincidencia numérica.

## Consecuencias

- **79 tests de backend** (antes 70) — nuevos: `accounts-payable.service.spec.ts`, `purchases.service.spec.ts` (ninguno de los dos tenía tests antes de esta ronda), más casos en `ecommerce.service.spec.ts` y `dashboard.service.spec.ts` (el de CxP se invirtió: antes confirmaba que *no* se acotaba, ahora confirma que sí)
- **Aislamiento multi-tenant ahora cubre 15 módulos**, sin excepciones pendientes por diseño de datos — las dos que quedaban en ADR-006 están resueltas
- Verificado con `prisma db push` + `npx prisma db seed` contra Postgres local, no solo con Prisma mockeado
- Nota para el futuro: si se necesita reatribuir CxP/órdenes de ecommerce históricas (las que quedaron con `sucursalId: null`), hace falta un script de backfill manual — no se generó uno porque no hay una señal confiable para inferir la sucursal de datos ya existentes sin arriesgar atribuciones incorrectas
