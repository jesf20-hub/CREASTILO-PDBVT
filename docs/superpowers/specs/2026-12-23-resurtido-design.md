# Diseño: captura de proveedores y punto de reorden ("Resurtido")

Fecha: 2026-12-23. Aprobado por el usuario en la conversación.

**Por qué:** los agentes dependen de `ProductoProveedor` y de `puntoReorden`/`existenciaMaxima`, y nada en el ERP los captura.

**Enfoque elegido:** tabla de captura masiva + tarjeta en la ficha del producto. Descartado: sólo ficha (lento con muchos productos); importar CSV (no pedido).

## Qué se construye
1. Pantalla "Resurtido" en el menú Productos: selector de almacén, buscador, filtros "Sin proveedor" y "Sin punto de reorden", edición en la tabla. Columnas: producto, proveedores (preferidos primero), costo, existencia, "Pedir cuando baje a", "Llenar hasta".
2. Ficha del producto: varios proveedores con costo, marcar preferidos, quitar; mínimo y máximo por almacén.
3. Al recibir una compra se actualiza el costo de ese proveedor en ese producto. La recepción muestra el costo y deja corregirlo.
4. El mapa de agentes enlaza a Resurtido cuando a un producto le falta proveedor o costo.

## Reglas
- VARIOS proveedores preferidos por producto (`esPrincipal` en varias filas; sin cambio al esquema). El usuario rechazó expresamente "uno solo".
- Compras: gana el más barato ENTRE los preferidos. Sin preferidos: el más barato de todos.
- La IA no puede salirse de los preferidos. Si uno no preferido es más barato, se avisa al autorizar y no se cambia solo. Reemplaza R17.
- `auto-po.service.ts` y `products.service.ts` leen `esPrincipal`: revisar que tomen al más barato de los preferidos.
- "Llenar hasta" >= "Pedir cuando baje a"; sin negativos.
- Permiso para editar: `products.update`. Respetar tenant.
- Sucursal con servidor propio: sus mínimos sólo se consultan en el principal (la subida de `inventario` pisa el cambio). Se capturan en la propia tienda, igual que sus proveedores, que no se comparten con el principal.
- Los paquetes quedan fuera de Resurtido, de los agentes y de las OC automáticas: no tienen existencia propia.

## Fuera
Proveedor distinto por sucursal; repartir un pedido entre proveedores.

## Consecuencias decididas al planear
- Con la regla "el más barato entre los preferidos" ya no queda nada que elegir: Compras decide con código y deja de consultar a la IA. Almacén y Finanzas la siguen usando. Efecto: las órdenes grandes ya no dependen de la tarjeta gráfica en ese paso.
- Al recibir, si el proveedor no estaba ligado al producto, se liga como no preferido con el costo recibido. Una liga quitada a mano conserva su estado; sólo se actualiza el costo.
- Quitar un proveedor desactiva la liga (`activo = false`), no la borra.
- El alta de proveedores sigue igual (importación CSV u OCR); no se agrega un formulario.
