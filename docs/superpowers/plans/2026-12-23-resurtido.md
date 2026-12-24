# Resurtido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Capturar en el ERP los proveedores (varios preferidos), su costo y el punto de reorden que usan los agentes.

**Architecture:** Una función pura ordena proveedores y la usan Compras y las OC automáticas. Un servicio nuevo dentro de `products` lee y guarda la captura. La pantalla `/products/resurtido` y una tarjeta en la ficha comparten el editor.

**Tech Stack:** NestJS 10, Prisma 5.22, PostgreSQL, React, Vite, TanStack Query, vitest, jest.

**Spec:** `docs/superpowers/specs/2026-12-23-resurtido-design.md`

## Global Constraints

- Sin cambios a `schema.prisma` y sin dependencias nuevas.
- Textos en español sencillo; "preferido" en pantalla, `esPrincipal` en la base.
- VARIOS preferidos por producto. Gana el más barato entre los preferidos activos con costo propio; sin preferidos, entre todos los activos.
- Compras no consulta a la IA y nunca cambia a un no preferido más barato: sólo avisa.
- Permisos: leer `products.read`, escribir `products.update`. Almacenes limitados con `TenantScopeService.getAlmacenIdsForTenant`.
- No escribir en la base `erp_abarrotes`. No tocar `C:\Users\PC\Desktop\jesf20`, ComfyUI, Ollama ni el puerto 3000. Sin push.
- Commits con `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

- Producto sin renglón de inventario en ese almacén: aparece con existencia 0 y se puede guardar (se crea el renglón).
- Dos preferidos y uno desactivado o con proveedor INACTIVO: no se elige.
- Recepción que llega mientras alguien edita: guardar un preferido no pisa el costo recién recibido.
- Sucursal con servidor propio: se ve en sólo lectura y el servidor rechaza el guardado.
- "Llenar hasta" menor que "Pedir cuando baje a", negativos, texto o vacío: mensaje claro, nada se guarda.

---

### Task 1: Regla de proveedores y costo al recibir

**Files:**
- Create: `backend/src/common/utils/proveedor-preferido.ts`, `backend/src/common/utils/proveedor-preferido.spec.ts`
- Modify: `backend/src/agentes/agente-compras.ts`, `backend/src/agentes/agentes.service.ts`, `backend/src/purchases/auto-po.service.ts`, `backend/src/purchases/purchases.service.ts`, y sus specs

**Interfaces:**
- Produces: `interface OpcionProveedor { proveedorId: number; esPrincipal: boolean; costoPropio: number }`; `ordenarProveedores<T extends OpcionProveedor>(opciones: T[]): T[]` (preferidos, luego con costo propio, luego menor costo, luego id; no muta). El primero es el elegido.
- Produces: en `datos` de la bitácora de Compras y en cada orden de `por-autorizar`: `masBaratos: { productoId: number; descripcion: string; proveedor: string; costo: number; costoElegido: number }[]`. En la orden, sólo los de sus renglones.

- [ ] **Step 1: Pruebas de `ordenarProveedores`**: preferidos a 32.50 y 31.80 más un no preferido a 30.90 → gana 31.80; sin preferidos → 30.90; preferido con costo 0 junto a preferido con costo → gana el que tiene costo; empate → menor id; el arreglo original no cambia.
- [ ] **Step 2: Compras**: usa `ordenarProveedores` (quitar `preferencia`, `masBarato` y todo el uso de `CerebroService`, instrucciones, esquema y validación de este agente). Origen siempre `REGLAS`. `masBaratos` lista un no preferido activo con costo propio menor que el costo propio del elegido, sólo si el elegido es preferido y tiene costo propio. Pruebas: el caso de arriba produce orden a 31.80 y un aviso de 30.90; sin preferidos no hay aviso; el cerebro no se llama.
- [ ] **Step 3: `agentes.service`**: entrega `masBaratos` por orden igual que `sinProveedor`. Bitácoras viejas sin el campo → `[]`. Prueba.
- [ ] **Step 4: OC automáticas**: `auto-po.service.ts` toma ligas y proveedores activos ordenados con la función, y no sólo `esPrincipal`. No cambies lo demás (IVA, cantidades). Prueba con dos preferidos y con uno inactivo.
- [ ] **Step 5: `receive()`**: dentro de la transacción, por renglón con `cantidadAceptada > 0` y `costoUnitario > 0`, `upsert` de `productoProveedor` por `productoId_proveedorId`: crear `{ ultimoCosto, esPrincipal: false }`; actualizar sólo `ultimoCosto`. Mismo producto en varios renglones: queda el último. Pruebas: actualiza, crea, no toca `activo` ni `esPrincipal`, y rechazado completo no cambia nada.
- [ ] **Step 6:** `npm test`, build y lint del backend en verde; commit.

### Task 2: API de captura

**Files:**
- Create: `backend/src/products/resurtido.service.ts`, `backend/src/products/resurtido.service.spec.ts`, `backend/src/products/dto/resurtido.dto.ts`
- Modify: `backend/src/products/products.controller.ts`, `backend/src/products/products.module.ts`

**Interfaces:**
- Consumes: `ordenarProveedores` (Task 1).
- Produces (bajo `/products`; declarar las rutas fijas antes de `:id`):
  - `GET resurtido?almacenId&search&filtro&page&limit`, `filtro` ∈ `sin-proveedor` | `sin-reorden` → `{ data: Fila[], total, page, limit, totalPages, soloLectura: boolean }`, con `Fila = { productoId, codigoInterno, descripcion, precioCompra, existencia, puntoReorden, existenciaMaxima, proveedores: { proveedorId, razonSocial, preferido, costo }[] }`. Números, no texto. Sólo productos ACTIVO; proveedores activos en el orden de la Task 1; orden por descripción e id.
  - `GET resurtido/almacenes` → `{ id, nombre, sucursal, soloLectura }[]`: activos, no VEHICULO, del alcance del usuario.
  - `GET :id/resurtido` → `{ proveedores, almacenes: { almacenId, nombre, existencia, puntoReorden, existenciaMaxima, soloLectura }[] }`.
  - `PUT :id/proveedores/:proveedorId` body `{ costo?: number; preferido?: boolean }`: crea o reactiva la liga y cambia sólo los campos enviados.
  - `DELETE :id/proveedores/:proveedorId`: `activo = false`, `esPrincipal = false`.
  - `PUT :id/resurtido/:almacenId` body `{ puntoReorden: number; existenciaMaxima: number }`: upsert del inventario cambiando sólo esos dos campos. `existenciaMaxima` 0 = sin tope (comprobar en `calculos.ts` qué hace `faltante` con 0 y documentarlo en la pantalla).

- [ ] **Step 1: Pruebas de validación**: negativo, no número, más de 4 decimales o mayor que 9,999,999 → 400; `existenciaMaxima` > 0 y < `puntoReorden` → 400 con "«Llenar hasta» no puede ser menor que «Pedir cuando baje a»"; producto, proveedor o almacén inexistente → 404; proveedor INACTIVO → 400.
- [ ] **Step 2: Pruebas de alcance**: almacén de otro tenant → 403 al escribir y fuera de las listas al leer; sucursal con `sucursalSync` activo → `soloLectura: true` y 400 al guardar.
- [ ] **Step 3: Pruebas de datos**: producto sin inventario sale con ceros; filtros correctos; paginación con total correcto; guardar sólo `preferido` no toca `ultimoCosto`; guardar mínimos no toca existencias ni costos.
- [ ] **Step 4:** Implementar. Escrituras con `@Audit('PRODUCTO', ...)` como las demás del controlador.
- [ ] **Step 5:** Pruebas, build y lint en verde; commit.

### Task 3: Pantalla Resurtido, ficha y avisos

**Files:**
- Create: `frontend/src/pages/products/ResurtidoPage.tsx`, `frontend/src/pages/products/ProveedoresEditor.tsx`, `frontend/src/pages/products/ResurtidoCard.tsx`, `frontend/src/pages/products/Resurtido.test.tsx`
- Modify: `frontend/src/App.tsx` (ruta `/products/resurtido` antes de `/products/:id`), `Sidebar.tsx` (menú Productos, "Resurtido", `products.read`), `services/api.ts`, `ProductDetailPage.tsx`, `pages/agentes/AgentesPage.tsx`, `pages/agentes/PanelDepartamento.tsx`

**Interfaces:**
- Consumes: rutas de la Task 2; `masBaratos` de la Task 1.

- [ ] **Step 1: Tabla**: almacén, buscador, filtros "Todos", "Sin proveedor", "Sin punto de reorden", paginación; filtro, almacén y búsqueda en la URL para poder enlazar. Columnas de la spec. Mínimo y máximo se editan en la celda y se guardan al salir o con Enter; Escape cancela; error junto a la celda sin perder lo escrito. "Falta" visible donde falte.
- [ ] **Step 2: `ProveedoresEditor`**: agregar (busca con `providersApi.list`), costo, marcar varios preferidos, quitar con confirmación. Explica "Entre tus preferidos se le pide al más barato" y señala cuál ganaría. Sin proveedores dados de alta: dirige a Proveedores.
- [ ] **Step 3: `ResurtidoCard`** en la ficha: editor más mínimos por almacén. Sólo lectura donde toque, con el motivo. Sin `products.update` no hay controles de edición.
- [ ] **Step 4: Agentes**: "sin proveedor" y "sin costo" enlazan a Resurtido con el producto buscado; la orden por autorizar muestra "Más barato con otro proveedor: …" con `masBaratos`, y también en la confirmación.
- [ ] **Step 5:** Pruebas vitest de cada paso; tsc, vitest y build en verde; accesible con teclado y usable a 390 px; commit.

### Task 4: Integrar, probar punta a punta y documentar

**Files:**
- Modify: `README.md`, `docs/vault/Decisiones/ADR-017-fase-7-agentes.md`, `docs/superpowers/specs/2026-12-22-agentes-departamento-design.md`
- Create: `docs/vault/Decisiones/ADR-018-resurtido.md`

- [ ] **Step 1:** `git merge main` (local). Hay un choque conocido en `README.md` con la v3.3: conservar lo de main y poner los pasos de los agentes como actualización posterior a v3.3.
- [ ] **Step 2: E2E** en base desechable `erp_agentes_e2e`, `AGENTES_IA=no`: producto nuevo → capturar proveedores y mínimos en la pantalla → agente pide al preferido más barato con aviso → autorizar → recibir a otro costo → el costo del proveedor cambió y la siguiente orden usa el nuevo. Además sólo lectura y permisos. Repetir los guiones previos de agentes, y borrar la base y el volcado al terminar.
- [ ] **Step 3: Documentos**: ADR-018 y quitar o corregir en ADR-017 y su spec lo que ya no aplica (sin pantalla de captura, IA en Compras, precio sobre principal, mediciones de Compras como historia).
- [ ] **Step 4:** Suites, builds y lint completos en verde; commit.
