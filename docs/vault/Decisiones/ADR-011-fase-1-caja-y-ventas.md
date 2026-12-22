# ADR-011 — Fase 1: controles de caja y ventas (traídos del CRM Abarrotera)

Ver también: [[../Index]] · [[../Roadmap]] · [[Decisiones/ADR-006-aislamiento-multi-tenant]] · [[Decisiones/ADR-008-todos-los-pendientes-accionables]]

**Fecha**: 2026-12-21
**Estado**: Implementado (rama `fase-1-caja-ventas`)

## Contexto

Se comparó el ERP con el CRM Abarrotera (Laravel) y se listaron 21 módulos que le faltan al ERP, en 4 fases. La Fase 1 cubre caja y ventas: PIN de supervisor, margen mínimo, lotes PEPS, límite de crédito en el punto de venta, retiros con límite y PIN, y catálogo de motivos.

## Decisiones

- **PIN de supervisor** (`SupervisorService`), con el mismo modelo del CRM:
  - Quien tiene `autorizaciones.approve` no necesita PIN.
  - Los demás reciben HTTP 409 `AUTORIZACION_REQUERIDA` y el frontend reintenta con el PIN (`usePinAutorizacion`).
  - 5 PIN incorrectos bloquean 1 minuto (429).
  - El PIN es de 4 a 6 dígitos, se guarda con bcrypt y no puede repetirse entre usuarios.
  - Cada autorización queda en la tabla `autorizaciones` (acción, quién pidió, quién autorizó, monto y referencia).
  - Acciones: `CANCELAR_VENTA`, `BAJO_MARGEN`, `CREDITO_EXCEDIDO` y `RETIRO_CAJA`. El retiro pide PIN siempre, aunque el usuario tenga el permiso.
- **Un solo motor de venta** (`VentaEngineService`): `/sales` y `/pospdv/sale` ya no tienen lógica duplicada.
- **Margen mínimo**:
  - Precio mínimo = costo / (1 − margen/100).
  - El margen del producto manda sobre el general (`ConfiguracionGeneral.margenMinimo`, por defecto 0, que equivale a no vender abajo del costo).
  - Se revisa con el precio neto de descuento.
- **PEPS por lote**:
  - Orden: caducidad (sin caducidad al final), luego fecha de ingreso y luego id.
  - Una línea de detalle por lote.
  - Lo que no cubren los lotes sale sin lote; no se bloquea la venta.
- **Crédito**:
  - El punto de venta revisa que el cliente esté activo y su límite.
  - Si se pasa del límite pide PIN (`CREDITO_EXCEDIDO`).
  - Los días de crédito salen del cliente (antes estaban fijos en 30).
  - Lo pagado en una venta a crédito cuenta como anticipo.
- **Caja**:
  - Efectivo esperado = inicial + (cobrado − cambio) + entradas − retiros.
  - El retiro no puede pasar del efectivo en caja.
  - `limiteEfectivoCaja` avisa en el punto de venta cuando hay que retirar.
- **Motivos**:
  - Catálogo con los tipos CANCELACION, DEVOLUCION, RETIRO, AJUSTE, MERMA, TRASPASO y VISITA, con 23 motivos de arranque en el seed.
  - Cancelar, retirar y devolver exigen un motivo, del catálogo o escrito a mano.

## Errores que ya venían y se corrigieron

- Cancelar desde el historial siempre daba 400: el frontend mandaba `motivo` y el DTO esperaba `motivoCancelacion`.
- `/pospdv/sale` no validaba lo que recibía, no revisaba el crédito y fijaba 30 días.
- La venta tomaba un solo lote y fallaba si ese lote no alcanzaba.
- El cierre de corte no restaba retiros y contaba el cambio como efectivo.
- La devolución del punto de venta:
  - sumaba existencia en todos los almacenes;
  - no usaba transacción;
  - cancelaba la venta completa aunque fuera una devolución parcial.
- El formulario de productos mandaba campos que no existen en el DTO, así que crear o editar siempre fallaba.
- El hook del escáner cancelaba todo Enter de la página, así que los formularios de caja no se enviaban con Enter.
- `GET /sales?limit=20` daba 500 porque `take` recibía el texto "20".

## Pendientes encontrados (no se tocaron)

- Unos 10 servicios repiten `query.limit || 20` sin convertir a número y probablemente también dan 500: cuentas por pagar, cuentas por cobrar, auditoría, CFDI, clientes, cortes, cotizaciones, devoluciones e inventario.
- La venta usa `sucursalId` como `almacen_id`.
- La devolución de una venta a crédito no ajusta la cuenta por cobrar.
- La devolución del punto de venta solo pide `sales.create`.
- El seed deja al rol VENDEDOR sin permisos.
- El frontend tiene el IVA fijo en 16%.

## Verificación

- Jest: 173 de 173 pruebas pasan. Se agregaron pruebas de supervisor, motor de venta y punto de venta.
- Frontend: `tsc` limpio y build bien.
- Prueba de punta a punta contra la API: 26 de 26.
- Flujo en el navegador: venta abajo del costo con PIN, cancelación con motivo y PIN, y las páginas de Autorizaciones y Motivos.
