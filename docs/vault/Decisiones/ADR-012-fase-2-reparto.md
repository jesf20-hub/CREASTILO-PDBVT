# ADR-012 — Fase 2: reparto, traspasos, visitas y mermas (traídos del CRM Abarrotera)

Ver también: [[../Index]] · [[Decisiones/ADR-011-fase-1-caja-y-ventas]]

**Fecha**: 2026-12-22
**Estado**: Implementado (rama `fase-2-reparto`)

## Contexto

La Fase 2 del plan de 21 módulos cubre la distribución: rutas de reparto (13), traspasos con envío y recepción (15), visitas de vendedores (19) y mermas con motivo y reporte (20). El modelo es el `RouteService` del CRM.

## Decisiones

- **Movimiento de lotes en un solo lugar** (`InventarioLotesService`):
  - `salida` toma por PEPS con bloqueo `FOR UPDATE`; lo que no cubren los lotes sale sin lote al último costo.
  - `entrada` regresa las mismas porciones (número de lote, costo, caducidad).
  - `traspasar` combina las dos. El traspaso inmediato de Inventarios ahora también conserva lotes; antes los perdía.
- **Rutas de reparto**:
  - La camioneta es un almacén con `tipo = VEHICULO`.
  - Estados: PLANEADA → CARGADA → EN_RUTA → CERRADA, o CANCELADA.
  - Cargar mueve la mercancía de los pedidos del almacén de origen a la camioneta, con sus lotes.
  - Cada entrega es una venta desde la camioneta (`VentaEngineService.registrar` con `almacenId` del vehículo, dentro de la misma transacción). Sólo se vende y factura lo entregado; contado o crédito, con PIN si se rebasa el crédito o el margen.
  - "No entregado" pide motivo de tipo `NO_ENTREGA`.
  - Cerrar o cancelar regresa todo lo que queda en la camioneta al almacén de origen.
  - El pedido queda PENDIENTE, ENTREGADO_PARCIAL o ENTREGADO según lo entregado (`cantidadEntregada`, `cantidadEnTransito` en `PedidoDetalle`).
  - Un pedido que va o fue por ruta ya no se puede convertir a venta en mostrador.
- **Traspasos con envío y recepción**:
  - Enviar saca la mercancía y guarda de qué lotes salió (`porciones`).
  - Recibir mete sólo lo que llegó, en los mismos lotes; la diferencia queda como faltante con su costo.
  - Cancelar antes de recibir regresa todo al origen. La camioneta no puede ser origen ni destino.
- **Mermas**:
  - Salen por PEPS y guardan su costo. No se editan; cancelar regresa los mismos lotes.
  - Cada motivo dice si la merma era evitable (`Motivo.evitable`). El reporte separa evitable y no evitable.
  - El ajuste de inventario ya no acepta MERMA: se registra en Inventarios → Mermas.
- **Visitas de vendedores**:
  - Cartera: `Cliente.vendedorId`, `ordenVisita` y `diaVisita` como días ISO ("1,3,5"). Se aceptan textos viejos como "Lunes".
  - La agenda del día sale de la cartera. Una visita sin venta pide motivo de tipo VISITA.
  - Crear un pedido registra la visita del día.
  - Resumen: planeadas, visitadas, con pedido, sin venta, efectividad y cobertura.
- **Permisos nuevos**: `rutas.*` (más `rutas.deliver`), `visitas.*`, `mermas.*`. Los traspasos usan `inventory.read` e `inventory.transfer`.

## Corrección de paso

- La paginación fallaba con 500 en unos 22 servicios (por ejemplo `/users?limit=200`) porque `page` y `limit` llegaban como texto. Se convierten con `Number()`.

## Verificación

- Backend: 182 pruebas pasan, incluida la consistencia de permisos. Frontend: vitest y build pasan.
- Prueba E2E contra la base: carga con lotes, entrega parcial a crédito que factura sólo lo entregado, cierre que regresa el sobrante, cancelación, traspaso con faltante, merma con costo y cancelación, visitas y efectividad.
- Navegador: se planeó, cargó, entregó y cerró una ruta; se envió y recibió un traspaso; se registró una merma; agenda, cartera y efectividad de visitas.

## Pendiente

- Cobranza en ruta de saldos viejos (no sólo de la venta del día).
- La venta de mostrador sigue usando la sucursal como almacén.
