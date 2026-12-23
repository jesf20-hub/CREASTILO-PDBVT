# Fase 6: huecos de cifras y de lotes. Plan de implementación

> **Para agentes:** SUB-SKILL OBLIGATORIA: usar superpowers:subagent-driven-development o superpowers:executing-plans para implementar este plan tarea por tarea. Los pasos usan casillas (`- [ ]`) para el seguimiento.

**Objetivo:** cerrar los 7 huecos de los grupos 1 y 2 de la lista posterior a la Fase 5. Son los que hoy pueden mostrar cifras equivocadas o dejar los lotes sin cuadrar con la existencia.

**Arquitectura:** cada hueco se cierra en el servicio que ya lo maneja, sin módulos ni permisos nuevos. Lo que comparten la caja y `/devoluciones` (aplicar a crédito e importe con descuento) se saca a funciones puras en `src/devoluciones/`. Los lotes siguen pasando por `InventarioLotesService`.

**Stack:** NestJS 10, Prisma 5.22 y PostgreSQL en el backend; React, Vite y TanStack Query en el frontend; Jest y vitest para las pruebas.

**Especificación:** grupos 1 y 2 de la lista de pendientes, en `Proyectos/ERP Abarrotes (jesf20).md` de la bóveda (sección Pendientes), y "Límites conocidos" de `docs/vault/Decisiones/ADR-015-fase-5-mermas.md`.

## Restricciones generales

- Rama `fase-6-huecos`, que sale de `main` (`198ca01`), con un commit por punto. Al final, ADR-016. No se une a `main` ni se sube sin que el usuario lo pida.
- Mensajes de commit como en la Fase 5: `Fase 6 (punto N): …`, terminados en `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Comentarios y textos en español; los comentarios explican el "antes" y citan el ADR-016.
- El esquema se aplica con `npx prisma db push`; el proyecto no usa migraciones.
- Sin permisos nuevos.
- Dinero en centavos con `c()` y `p()` de `src/common/utils/fechas.ts`. Días de negocio con `hoy()`, `inicioDelDia()` y `sumarDias()`; nunca con `new Date(y, m, d)`.
- Las pruebas usan la base `erp_abarrotes` sólo en la prueba de punta a punta, con el servidor en el puerto 3100 (el 3000 lo ocupa otro proyecto).
- Antes de cada commit: `npm test` en `backend/` en verde; si se tocó el frontend, `npx tsc --noEmit` y `npx vitest run` en `frontend/`.

## Puntos a vigilar en la revisión

1. Devolución a crédito de una venta que el cliente ya pagó en parte: sólo baja lo que queda del saldo y el resto es reembolso (prueba en la tarea 2).
2. Tienda que sube una merma y después la cancela: en la nube cambia el estatus en vez de quedarse ACTIVA (prueba en la tarea 1).
3. Ajuste de conteo de un producto sin lote (`aplicaLote = false`): debe seguir funcionando igual que antes (prueba en la tarea 5).
4. Lote que se agota y luego vuelve a entrar por devolución o cancelación de merma: regresa a DISPONIBLE (prueba en la tarea 7).
5. Cambios a los lotes hechos con SQL directo: deben mover `updated_at`; si no, la tienda nunca los sube (prueba en la tarea 7).

---

### Tarea 1: Las mermas de la tienda suben a la nube (punto 1)

**Archivos:**
- Modificar: `backend/prisma/schema.prisma` (modelo `Merma`)
- Modificar: `backend/src/sync/tablas.ts`, `backend/src/sync/sync-tienda.service.ts`, `backend/src/sync/sync-nube.service.ts`
- Prueba: `backend/src/sync/sync.spec.ts`

**Interfaces:**
- Produce: `TABLAS_SUBIDA = ['clientes', 'lotes', 'ventas', 'movimientos', 'mermas', 'inventario', 'cortes']`.

- [ ] **Paso 1:** en `Merma`, agregar `updatedAt DateTime @default(now()) @updatedAt @map("updated_at")` y `@@index([updatedAt])`. Correr `npx prisma db push` y `npx prisma generate`.
- [ ] **Paso 2: pruebas que fallan** (en el `describe('SyncNubeService')` de `sync.spec.ts`, con el mismo `tx` falso que ya usa):
  - `it('guarda la merma de la tienda y una cancelación posterior pisa el estatus')`: `subir(s, 'mermas', [merma])` llama `merma.upsert` con `where: { id }`, `create` con la fila y `update` sin `id` ni `folio`. Con la misma merma en estatus `CANCELADA`, `update.estatus` es `'CANCELADA'`.
  - `it('rechaza una merma fuera del rango o de otro almacén')`: lanza `BadRequestException`.
  - En el `describe` de la tienda: `consultaSubida('mermas', null)` devuelve `modelo: 'merma'`, filtra por rango de ids y por los almacenes de la sucursal, y ordena por `updatedAt` e `id`.
- [ ] **Paso 3:** correr `npx jest src/sync` y confirmar que fallan.
- [ ] **Paso 4: implementar.**
  - Agregar `'mermas'` a `TABLAS_SUBIDA`, después de `'movimientos'`.
  - `case 'mermas'` en `consultaSubida`: `{ modelo: 'merma', where: { AND: [despues, propios, deAlmacenes] }, orderBy: porFecha }`.
  - Rama `'mermas'` en `subir`: `leer('merma')`, luego `rango` y `almacen`, y `upsert` por id con `update: sinCampos(f, ['id', 'folio'])`.
  - Agregar `'merma'` a `MODELOS_SUBIDA`.
  - En `recuperacion`, tomar también los folios de `mermas` (`UNION ALL` en la consulta de folios), para que una tienda reinstalada no repita `S{n}-MR-…`.
- [ ] **Paso 5:** correr `npx jest src/sync` y confirmar que pasa; luego `npm test` completo.
- [ ] **Paso 6:** commit `Fase 6 (punto 1): las mermas de la tienda suben a la nube`.

### Tarea 2: La devolución de la caja baja la cuenta por cobrar (punto 2)

**Archivos:**
- Crear: `backend/src/devoluciones/credito-devolucion.ts`
- Modificar: `backend/src/devoluciones/devoluciones.service.ts`, `backend/src/pospdv/pospdv.service.ts`
- Prueba: `backend/src/devoluciones/credito-devolucion.spec.ts`, `backend/src/pospdv/pospdv.service.spec.ts`

**Interfaces:**
- Produce: `aplicarDevolucionACredito(tx: Prisma.TransactionClient, venta: { id: number; tipoVenta: string; clienteId: number | null }, totalCentavos: number): Promise<number>`. Devuelve los centavos aplicados al saldo.

- [ ] **Paso 1: pruebas que fallan** en `credito-devolucion.spec.ts`:
  - `it('baja primero el saldo de las cuentas de la venta, en orden')`: cuentas con saldo 30.00 y 50.00 y total 60.00. La primera queda en 0 y `PAGADA_TOTAL`, la segunda en 20.00 y `PAGADA_PARCIAL`; `cliente.saldoActual` baja 60; devuelve 6000.
  - `it('si la devolución pasa del saldo, sólo aplica el saldo')`: saldo 25.00 y total 40.00 devuelven 2500.
  - `it('una venta de contado no toca cuentas ni cliente')`: devuelve 0 y no llama `cuentaCobrar.update`.
- [ ] **Paso 2: prueba que falla** en `pospdv.service.spec.ts`: `it('la devolución en la caja de una venta a crédito baja la cuenta por cobrar')`. Llama `cuentaCobrar.update` y guarda `aplicadoCredito` y `reembolso` en la devolución.
- [ ] **Paso 3:** correr `npx jest src/devoluciones src/pospdv` y confirmar que fallan.
- [ ] **Paso 4: implementar.**
  - Mover el bloque de crédito de `DevolucionesService.create` (líneas 148 a 171) a `aplicarDevolucionACredito`, y usarlo desde ahí.
  - En `devolucionPos`, después de crear la devolución y de las bajas, llamar `aplicarDevolucionACredito(tx, venta, c(dev.total))` y actualizar `aplicadoCredito` y `reembolso`, igual que `/devoluciones`. Esto va antes de marcar la venta `CANCELADA` por devolución total.
- [ ] **Paso 5:** correr las pruebas y confirmar que pasan; luego `npm test` completo.
- [ ] **Paso 6:** commit `Fase 6 (punto 2): la devolución de la caja baja la cuenta por cobrar`.

### Tarea 3: `/devoluciones` descuenta el descuento del renglón (punto 3)

**Archivos:**
- Crear: `backend/src/devoluciones/importe-devolucion.ts`
- Modificar: `backend/src/devoluciones/devoluciones.service.ts`, `backend/src/pospdv/pospdv.service.ts`
- Prueba: `backend/src/devoluciones/importe-devolucion.spec.ts`

**Interfaces:**
- Produce: `importeDevuelto(detalle: { cantidad: unknown; precioUnitario: unknown; descuento: unknown; iva: unknown }, cantidad: number): { subtotal: number; iva: number; total: number }`. El descuento del renglón es el total del renglón (así lo guarda `venta-engine`) y se reparte en proporción a la cantidad devuelta. El IVA va sobre el importe ya descontado.

- [ ] **Paso 1: pruebas que fallan:**
  - `it('reparte el descuento del renglón en proporción')`: renglón de 10 a 20.00 con descuento 20.00 e IVA 16; al devolver 5 da `{ subtotal: 90, iva: 14.4, total: 104.4 }`.
  - `it('sin descuento es precio por cantidad')`: devolver 3 a 10.00 con IVA 0 da `{ subtotal: 30, iva: 0, total: 30 }`.
- [ ] **Paso 2:** correr la prueba y confirmar que falla.
- [ ] **Paso 3:** implementar `importeDevuelto` y usarlo en `DevolucionesService.create` y en `devolucionPos`. Ahí reemplaza la fórmula en línea; el resultado no cambia.
- [ ] **Paso 4:** correr `npm test` y confirmar que pasa.
- [ ] **Paso 5:** commit `Fase 6 (punto 3): /devoluciones descuenta el descuento del renglón`.

### Tarea 4: Ventas del dashboard por día de la tienda (punto 4)

**Archivos:**
- Modificar: `backend/src/dashboard/dashboard.service.ts`
- Prueba: `backend/src/dashboard/dashboard.service.spec.ts`

- [ ] **Paso 1: prueba que falla:** `it('las ventas del día empiezan a la medianoche de la tienda')`.
  - Datos: `TZ_NEGOCIO = 'America/Chihuahua'`, `jest.useFakeTimers().setSystemTime(new Date('2026-12-23T05:30:00Z'))`. Son las 23:30 del 22 en la tienda.
  - Lo que se comprueba: la primera llamada a `venta.aggregate` tiene `where.createdAt.gte` igual a `2026-12-22T06:00:00.000Z`, y la de ayer, `2026-12-21T06:00:00.000Z`. La del mes empieza en `2026-12-01T06:00:00.000Z`.
- [ ] **Paso 2:** correr la prueba y confirmar que falla.
- [ ] **Paso 3:** en `getDashboard`, usar `startOfDay = inicioDelDia(hoy())`, `startOfYesterday = inicioDelDia(sumarDias(hoy(), -1))` y `startOfMonth = inicioDelDia(hoy().slice(0, 8) + '01')`. En `getAlertas`, el conteo de lotes vencidos agrega `cantidadActual: { gt: 0 }`.
- [ ] **Paso 4:** correr `npm test` y confirmar que pasa.
- [ ] **Paso 5:** commit `Fase 6 (punto 4): ventas del dashboard por día de la tienda`.

### Tarea 5: Los ajustes de conteo mueven los lotes (punto 5)

**Archivos:**
- Modificar: `backend/src/inventory/dto/inventory.dto.ts` (`AdjustInventoryDto.loteId?: number`), `backend/src/inventory/inventory.service.ts`
- Modificar: `frontend/src/pages/inventory/InventoryPage.tsx` (lote opcional en el formulario de ajuste)
- Prueba: `backend/src/inventory/inventory.service.spec.ts`

**Interfaces:**
- Consume: `InventarioLotesService.salida` y `entrada`. Ya está inyectado en `InventoryService` como `this.lotes`.

- [ ] **Paso 1: pruebas que fallan**, en un `describe('ajustes de conteo con lotes (ADR-016)')` nuevo:
  - `it('el faltante sale por PEPS de los lotes')`: `AJUSTE_NEGATIVO` sin `loteId` llama `lotes.salida` con `tipo: 'AJUSTE_NEGATIVO'`, `referenciaTipo: 'AJUSTE'`, la cantidad y sin `deLotes`.
  - `it('el faltante de un lote elegido sale de ese lote')`: con `loteId` lleva `deLotes: [{ loteId, cantidad, costo }]`; si el lote tiene menos de lo pedido, lanza `BadRequestException`.
  - `it('el sobrante con lote vuelve a ese lote y sin lote entra sin lote')`: `lotes.entrada` recibe la porción con el `numeroLote`, la caducidad y el costo del lote, o con `numeroLote: null` y `ultimoCosto`.
  - `it('rechaza un lote de otro producto o almacén')`.
  - `it('un producto sin lote se ajusta igual que antes')`: `AJUSTE_NEGATIVO` sin `loteId` en un producto con `aplicaLote: false` llama `lotes.salida`, sin `deLotes`.
- [ ] **Paso 2:** correr `npx jest src/inventory` y confirmar que fallan.
- [ ] **Paso 3: implementar `adjust`** dentro de una transacción con `this.lotes`. Sigue rechazando `MERMA`. Devuelve el `inventario` actualizado con el mismo `include` de hoy.
- [ ] **Paso 4: frontend.** En el modal de ajuste de `InventoryPage`, si el producto maneja lote, mostrar un `<select>` de lotes. Se llena con `inventoryApi.lotes({ productoId, almacenId, estatus: 'DISPONIBLE' })`, o con la llamada que ya use `LotesPage`. La opción vacía dice "Sin elegir (PEPS / sin lote)". El `loteId` sólo se manda si se elige uno.
- [ ] **Paso 5:** correr `npm test` en `backend/`, y `npx tsc --noEmit` y `npx vitest run` en `frontend/`. Todo debe pasar.
- [ ] **Paso 6:** commit `Fase 6 (punto 5): los ajustes de conteo mueven los lotes`.

### Tarea 6: Caducidad al volver a entrar a un lote, y compras con lote repetido (punto 6)

**Archivos:**
- Modificar: `backend/src/common/services/inventario-lotes.service.ts`, `backend/src/purchases/purchases.service.ts`
- Prueba: `backend/src/common/services/inventario-lotes.service.spec.ts`, `backend/src/purchases/purchases.service.spec.ts`

**Interfaces:**
- Produce: `export function caducidadAlUnir(actual: Date | null, entrante: Date | null): Date | null`, en `inventario-lotes.service.ts`. Devuelve la más próxima de las dos que no sean null. Así PEPS vende primero lo que caduca antes y no se esconde una caducidad corta.

- [ ] **Paso 1: pruebas que fallan:**
  - `it('caducidadAlUnir se queda con la más próxima')`: casos `(null, d)`, `(d, null)`, `(2027-01-10, 2027-01-05)` y `(null, null)`.
  - `it('entrada a un lote existente conserva la caducidad más próxima')`: el `update` de `productoLote` lleva `fechaCaducidad` igual a la más próxima.
  - En purchases: `it('recibir un lote que ya existe lo suma con la caducidad más próxima y costo promedio')`. Con 10 a 8.00 existentes y 10 a 12.00 recibidos: `cantidadActual` 20, `cantidadInicial` 20, `costoUnitario` 10. Ya no truena por el único `(producto, almacén, número)`.
- [ ] **Paso 2:** correr las pruebas y confirmar que fallan.
- [ ] **Paso 3: implementar.**
  - En `entrada`, cambiar el `upsert` por `findUnique` y luego `create` o `update`. El `update` incrementa la cantidad, vuelve a `DISPONIBLE` y pone `fechaCaducidad: caducidadAlUnir(...)`.
  - En `receive`, hacer lo mismo con el lote de la compra: costo promedio ponderado por cantidad y `cantidadInicial` incrementada.
- [ ] **Paso 4:** correr `npm test` y confirmar que pasa.
- [ ] **Paso 5:** commit `Fase 6 (punto 6): caducidad al volver a entrar a un lote y compras con lote repetido`.

### Tarea 7: Los lotes vacíos quedan AGOTADO (punto 7)

**Archivos:**
- Modificar: `backend/src/common/services/inventario-lotes.service.ts`
- Crear: `backend/prisma/lotes-agotados.ts`, un script que se puede repetir
- Prueba: `backend/src/common/services/inventario-lotes.service.spec.ts`

- [ ] **Paso 1: pruebas que fallan:**
  - `it('el lote que se vacía queda AGOTADO')`: después de sacar todo un lote en `salida`, hay un `$executeRawUnsafe` que pone `"estatus" = 'AGOTADO'` sólo si `estatus = 'DISPONIBLE'` y `cantidad_actual <= 0.00001`.
  - `it('las salidas mueven updated_at del lote')`: cada `UPDATE "producto_lotes"` de `salida` incluye `"updated_at" = NOW()`.
  - `it('un lote AGOTADO que vuelve a entrar queda DISPONIBLE')`: el `update` de `entrada` lleva `estatus: 'DISPONIBLE'`.
- [ ] **Paso 2:** correr las pruebas y confirmar que fallan.
- [ ] **Paso 3: implementar.**
  - En las dos ramas de `salida` (`deLotes` y PEPS), el `UPDATE` resta la cantidad y pone `"updated_at" = NOW()`. Después va el `UPDATE` a `AGOTADO` del paso 1.
  - Revisar con grep los demás `UPDATE "producto_lotes"` crudos del backend y agregarles `"updated_at" = NOW()`.
- [ ] **Paso 4: script `prisma/lotes-agotados.ts`** (se corre con `npx ts-node`):
  - Pasa a `AGOTADO` los lotes `DISPONIBLE` con `cantidad_actual <= 0`.
  - Lista sin tocar nada los productos y almacenes cuya suma de lotes disponibles pasa de la existencia, para que alguien los cuente.
  - Imprime cuántos cambió.
- [ ] **Paso 5:** correr `npm test` y confirmar que pasa.
- [ ] **Paso 6:** commit `Fase 6 (punto 7): los lotes vacíos quedan AGOTADO`.

### Tarea 8: ADR-016, prueba de punta a punta y nota

**Archivos:**
- Crear: `docs/vault/Decisiones/ADR-016-fase-6-huecos.md`, con el mismo formato que el ADR-015: contexto, tabla de puntos y commits, decisiones, al actualizar, límites y pruebas.
- Modificar: `docs/vault/Index.md`, `docs/vault/Decisiones/ADR-015-fase-5-mermas.md`
  - En el ADR-015 ya está el cambio de estado sin commit. Además, sus límites cerrados apuntan al ADR-016.
- Modificar fuera del repo: la nota de la bóveda `Proyectos/ERP Abarrotes (jesf20).md`.

- [ ] **Paso 1:** contra la base de demo, `npx prisma db push`, y luego `npx ts-node prisma/lotes-agotados.ts`. Anotar lo que reporta.
- [ ] **Paso 2:** prueba de punta a punta con el servidor en 3100. Comprobar:
  - Devolución en la caja de una venta a crédito: baja la CxC.
  - Devolución con descuento: el importe sale con el descuento.
  - Ajuste negativo de Frijoles (id 9): baja sus lotes.
  - Compra con un lote repetido: se suma al lote.
  - Lote que se vacía: queda AGOTADO.
  - Dashboard: no truena.

  Al terminar, cancelar o dejar inactivos los datos E2E, como en la Fase 5.
- [ ] **Paso 3:** escribir el ADR-016 y el `Index`, y commit `ADR-016: Fase 6, huecos de cifras y de lotes`. Ese commit incluye el cambio pendiente del ADR-015.
- [ ] **Paso 4:** actualizar la nota de la bóveda: estado, pendientes (quitar los cerrados), bitácora y última actualización.
