# ADR-019 — Crédito compartido entre sucursales

Ver también: [[../Index]] · [[Decisiones/ADR-014-fase-4-avanzado]] · [[Decisiones/ADR-016-fase-6-huecos]] · [[Decisiones/ADR-013-fase-3-finanzas]]

**Fecha**: 2026-12-23
**Estado**: Implementado en la rama `credito-sucursales` (sin unir)

## Contexto

Desde la Fase 4 (ADR-014), cada tienda guardaba sola sus ventas a crédito: la cuenta por cobrar y el saldo del cliente se quedaban en la tienda. El principal y las demás tiendas no veían esa deuda, así que el cliente podía pasarse de su límite comprando en otra sucursal y el principal no podía cobrarla ni reportarla.

## Decisión

El saldo se comparte, y cada cuenta se cobra donde se vendió.

- **Subida.** La tabla `cuentasCobrar` sube después de las ventas, con sus abonos. El principal revisa que la cuenta y cada abono estén en el rango de ids de la tienda y que la venta sea de esa sucursal.
- **Saldo en el principal.** Al guardar una cuenta, el saldo del cliente se mueve sólo por la diferencia con lo que el principal ya tenía de esa cuenta (cancelada cuenta 0). Repetir un envío no mueve nada; un abono, una devolución o una cancelación en la tienda bajan lo justo. La cuenta previa se bloquea con `FOR UPDATE` antes de calcular la diferencia.
- **Bajada.** Cada cliente baja con `saldoFuera`: su saldo en el principal menos lo que deben, según el principal, las cuentas de esa tienda.
- **Saldo en la tienda.** `saldoActual = saldoFuera + lo que deben las cuentas de la tienda`, calculado en la tienda. Así una venta a crédito que todavía no sube no se pierde. Se bloquean los clientes antes de sumar y se escribe con SQL directo, sin mover `updatedAt`, para que el cliente no vuelva a subir en cada ciclo.
- **Primera vez.** La tienda baja otra vez todos los clientes una sola vez (clave `credito_compartido` en `sync_estado`).
- **Qué se rechaza en el principal.** Abonar a una cuenta de una tienda, devolver una venta a crédito de una tienda y cancelar una venta de una tienda. La tienda es la dueña: su siguiente subida pisaría el cambio. El mensaje dice en qué sucursal se hace.

Sin cambio de esquema. El código está en `backend/src/sync/credito-compartido.ts`.

## Al actualizar una instalación

1. Primero el principal y luego las tiendas. Un principal viejo rechaza la tabla `cuentasCobrar`; una tienda vieja con principal nuevo sigue como antes (ignora `saldoFuera`).
2. En el primer ciclo, cada tienda sube todas sus cuentas por cobrar. El principal suma su deuda a cada cliente, y la tienda vuelve a bajar todos los clientes con el saldo compartido.

## Límites conocidos

- **Cobrar en otra sucursal.** Una cuenta sólo se cobra en la tienda que la vendió, y una cuenta del principal sólo en el principal.
- **Sin internet.** Mientras una tienda no sincroniza, las demás no ven sus ventas a crédito nuevas ni sus abonos.
- **Saldo vencido.** `saldoVencido` no se comparte.
- **Saldos viejos del principal.** Si el saldo de un cliente en el principal ya no coincidía con sus cuentas, la diferencia sigue (el principal mueve diferencias; no recalcula).

## Pruebas

- Backend: 349 pruebas de Jest, entre ellas 15 nuevas de crédito compartido. tsc y lint limpios; frontend con 27 pruebas de vitest.
- Prueba de punta a punta con un principal y una tienda en bases desechables: 18 de 18. Cubre:
  - una venta a crédito en cada lado, y el abono en la tienda;
  - rechazos en el principal;
  - sincronizaciones repetidas;
  - la tienda sin pendientes;
  - la cancelación en la tienda.
- La prueba de punta a punta de la Fase 6 sigue en 24 de 24.
