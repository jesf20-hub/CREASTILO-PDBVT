---
name: erp-operacion
description: Mejora la operación diaria del ERP: POS, inventarios, compras, ventas, devoluciones
license: MIT
metadata:
  module: operacion
---

# ERP Operación — Guía de Mejora Continua

## POS (Ventas)
- **Catálogo rápido**: El buscador de productos en POS debe priorizar resultados por código de barras > código interno > descripción. Mantener debounce de 300ms.
- **Pago múltiple**: Soportar split payments (efectivo + tarjeta + transferencia en una misma venta). El monto restante se actualiza automáticamente.
- **Vuelto**: Calcular cambio automático cuando el pago en efectivo supera el total. Mostrar en pantalla antes de finalizar.
- **Ticket**: Después de cada venta, mostrar modal de ticket con resumen. Incluir: folio, productos, cantidades, precios, total, método de pago, vuelto.
- **Cancelación**: Permitir cancelar solo si la venta no tiene CFDI timbrado. Registrar motivo y quién canceló. Reintegrar inventario automáticamente.
- **Cliente rápido**: Permitir seleccionar "Público General" por defecto. Botón para crear cliente rápido sin salir del POS.

## Inventarios
- **Stock mínimo**: Cada producto debe tener `existenciaMinima` configurable. Alertar en dashboard y al hacer venta cuando se alcanza.
- **Traspasos**: Al hacer traspaso entre almacenes, registrar movimiento de salida y entrada en una sola transacción. Validar que el almacén origen tenga suficiente stock.
- **Ajustes**: Solo usuarios con permiso `inventory.adjust` pueden hacer ajustes. Registrar motivo obligatorio. Costo promedio se recalcula automáticamente.
- **Lotes**: Los productos con `aplicaLote=true` deben elegir lote al vender. El lote se descuenta automáticamente. Marcar como AGOTADO cuando `cantidadActual <= 0`.
- **Caducidades**: Resaltar en rojo en UI los lotes vencidos. No permitir vender productos de lotes vencidos.

## Compras
- **Solicitudes de compra**: Flujo: BORRADOR → PENDIENTE_APROBACION (al enviar) → APROBADA/RECHAZADA. Solo usuarios con permiso `purchases.approve` pueden aprobar.
- **Órdenes de compra**: Generar folio automático OC-YYYYMM-NNNNNN. Al recibir, actualizar inventario y costo promedio. Las OC canceladas no pueden recibirse.
- **Recepción parcial**: Permitir recibir cantidades parciales. Mostrar cantidad pendiente. Si `cantidadRecibida < cantidadOrdenada`, la OC queda RECIBIDA_PARCIAL.
- **Factura de proveedor**: Al recibir, opcionalmente registrar factura del proveedor. Esto genera automáticamente una cuenta por pagar.

## Devoluciones
- **Flujo**: Seleccionar venta → elegir productos y cantidades a devolver → registrar motivo → confirmar.
- **Inventario**: Al confirmar, reintegrar productos al almacén de la venta original. Si el producto tiene lote, reintegrar al lote original.
- **Nota de crédito**: Si `tipoDevolucion = 'NOTA_CREDITO'`, generar un abono a la cuenta por cobrar del cliente en lugar de reintegrar inventario.

## Reportes
- **Ventas**: Filtros por fecha, sucursal, vendedor, cliente, método de pago. Exportar a CSV con BOM UTF-8 para Excel.
- **Inventario**: Incluir valorización (costo promedio vs precio venta). Filtro por almacén, categoría, producto.
- **Compras**: Por proveedor, rango de fechas, estatus.
- **Top productos**: Por cantidad vendida y por monto total en un período.
