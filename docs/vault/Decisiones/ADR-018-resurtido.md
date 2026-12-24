# ADR-018 — Resurtido: proveedores preferidos y punto de reorden

Ver también: [[../Index]] · [[Decisiones/ADR-017-fase-7-agentes]] · [[Decisiones/ADR-006-aislamiento-multi-tenant]]

**Fecha**: 2026-12-23
**Estado**: Implementado (rama `fase-7-agentes`)

## Contexto

Los agentes piden con base en el proveedor de cada producto, su costo y el punto de reorden, y nada en el ERP capturaba esos datos. Además, tener un solo proveedor principal por producto no corresponde a cómo compra la tienda: hay varios de confianza y se le pide al que esté más barato.

## Dónde se captura

| Parte | Dónde |
|---|---|
| Tabla con almacén, buscador y filtros «Sin proveedor» y «Sin punto de reorden» | Productos → Resurtido (`/products/resurtido`) |
| Lo mismo para un producto, con todos sus almacenes | Tarjeta «Resurtido» en la ficha |
| API | `backend/src/products/resurtido.service.ts` |
| Regla para elegir proveedor | `backend/src/common/utils/proveedor-preferido.ts` |

Ver pide `products.read`; cambiar pide `products.update`. No hay tablas, columnas ni permisos nuevos: "preferido" es `esPrincipal`, ahora permitido en varias ligas del mismo producto.

## Decisiones

### A quién se le pide

- **Gana el más barato entre los preferidos.** Sin preferidos, el más barato de todos. En empate, el de id menor.
- Un proveedor inactivo o una liga quitada no cuentan.
- Dentro de cada grupo, quien tiene costo propio va antes que quien no lo tiene.
- Si un no preferido es más barato, se avisa en Agentes, en la orden y al confirmar. La orden no se cambia sola.
- "Generar OC Automáticas" usa la misma regla para elegir proveedor. El costo no: ver los límites.
- **Los paquetes quedan fuera** de la lista, de los agentes y de las OC automáticas, y el servidor rechaza capturarles mínimos o proveedor. No tienen existencia propia: se resurten los productos que llevan.
- **Compras dejó de consultar a la IA.** Con esta regla no queda nada que elegir. Almacén y Finanzas la siguen usando. Si algún día se quiere el criterio de la IA en Compras, hay que volver a programarlo.
- **Un preferido sin costo no se salta.** Si ningún preferido tiene costo propio, los agentes usan el último costo del inventario o el precio de compra. Si tampoco hay, el producto no se pide y sale en «sin costo»: no se inventa un costo ni se pasa a un no preferido.

### El costo se actualiza al recibir

- El costo va **sin IVA y por la unidad de medida del producto**. Las pantallas lo dicen y enseñan la unidad.
- Recepciones muestra el costo de cada renglón. Empieza con el de la orden, se puede corregir y señala si cambió. Vacío no se registra. En 0 pide confirmar que es bonificación, y entonces el costo guardado del proveedor no cambia. El servidor rechaza un costo negativo.
- Recibir una compra guarda el costo recibido como último costo de ese proveedor en ese producto. La siguiente orden ya compara con él.
- Si el proveedor no estaba ligado al producto, se liga **como no preferido**. Así su costo existe para comparar. En un producto sin preferidos, ese proveedor puede ganar por barato.
- Recibir no cambia la marca de preferido ni revive una liga quitada.

### Mínimos

- «Pedir cuando baje a» es `puntoReorden` y «Llenar hasta» es `existenciaMaxima`, por almacén.
- «Llenar hasta» vacío o en 0 llena hasta el doble de «Pedir cuando baje a».
- **«Llenar hasta» igual a «Pedir cuando baje a» se respeta:** se pide sólo lo justo para rebasarlo. Antes se llenaba al doble.
- Un «Llenar hasta» de antes que sea menor que «Pedir cuando baje a» no se respeta: la casilla avisa que se llenará al doble.
- No puede ser menor que «Pedir cuando baje a». Tampoco se aceptan negativos, texto ni más de 4 decimales.
- Un producto sin renglón de inventario sale con existencia 0; el renglón se crea al guardar.

### Captura

- Cada casilla se guarda al salir o con Enter. Lo que no se pudo guardar se queda escrito y marcado; si se cambia de página, un aviso dice qué producto y qué dato faltó.
- Se manda sólo el dato que cambió del proveedor: marcar un preferido no pisa un costo recién recibido.
- Quitar un proveedor desactiva la liga, no la borra. Al volver a agregarlo, entra sin la marca de preferido.
- Los renglones no se mueven ni desaparecen al completarlos bajo un filtro. «Ver los que faltan» trae los siguientes.

### Sucursal con servidor propio

- Sus mínimos se capturan **en la tienda** y suben al principal con su inventario. En el principal sólo se consultan, y el servidor rechaza cambiarlos: la subida los pisaría.
- La tienda sólo ve y captura los mínimos de su propia sucursal. Los de otra no subirían.
- En la tienda también se capturan proveedores, costo y preferidos. **Se quedan ahí:** no se comparten con el principal ni con otras tiendas, y los del principal no bajan. Si la base de la tienda se reinstala, los mínimos vuelven del principal, pero los proveedores hay que capturarlos otra vez.
- Lo demás del producto sigue bloqueado en la tienda (ADR-014). Sólo pasan `PUT products/:id/resurtido/:almacenId` y `PUT` o `DELETE products/:id/proveedores/:proveedorId`.
- **El costo que se recibe en esa tienda se queda en la tienda.** Las ligas de proveedores no viajan en la sincronización, así que el principal no ve ese costo. Esas sucursales no usan los agentes.

## Límites conocidos

- **Alta de proveedores.** Sigue siendo por CSV u OCR; no hay formulario.
- **Pantalla chica.** A 390 px el menú lateral general del ERP deja casi sin espacio cualquier página, también ésta.
- **Auditoría.** La bitácora guarda el producto que se cambió, no el proveedor ni el almacén.
- **Botón Atrás del navegador.** Lo escrito en una casilla sin salir de ella se pierde sin aviso.
- **OC automáticas.** Siguen sin descontar lo que viene en camino, saltan los productos en cero y ponen IVA de 16 % a todo. Sólo cambió cómo eligen proveedor y que ya no piden paquetes.
- **Costo en las OC automáticas.** Si el proveedor no tiene costo propio, usan el precio de compra, no el último costo del inventario. Sin ninguno de los dos, crean el renglón en $0. Los agentes, en cambio, no piden un producto sin costo.
- **Proveedor quitado después.** Si se quita o se da de baja al proveedor cuando la orden ya está hecha, autorizarla no avisa.
- **Permiso para agregar proveedor.** Además de `products.update` hace falta `providers.read`, porque el buscador consulta el catálogo de proveedores.
- Un mismo proveedor preferido vale para todas las sucursales, y un pedido no se reparte entre proveedores.

## Al actualizar

No hay pasos propios: van con los de la Fase 7 (README y ADR-017). Con sucursales de servidor propio, primero el principal; en las tiendas no se corre la semilla de los agentes. Antes de encender los agentes conviene pasar por los dos filtros de Resurtido.

## Pruebas

- Backend: 63 suites, 726 pruebas, compilación y ESLint limpios. Frontend: 105 pruebas de vitest, tsc y compilación limpios.
- Punta a punta, en una copia desechable de la base con PostgreSQL 18 y `AGENTES_IA=no`:
  - 30 por la API con dos servidores: totales y páginas de los filtros, 20 guardados a la vez del mismo proveedor y del mismo mínimo (sin errores ni ligas repetidas), la regla de proveedores, recibir a otro costo, permisos, sucursal con servidor propio y OC automáticas.
  - 22 en el navegador: capturar un producto nuevo, orden con aviso, autorizar, recibir a otro costo **desde la pantalla de Recepciones** y que la siguiente orden use el nuevo (en la primera entrega esa recepción sólo se había hecho por la API); paquete sin tarjeta, menú, aviso del tope; avisos de lo que no se guardó, sólo lectura, claro y oscuro a 1366 px.
  - 19 de la ronda final: paquetes fuera de la lista, de los agentes y de las OC automáticas; recibir en 0 y en negativo; un servidor en modo TIENDA que captura lo suyo, bloquea lo demás y sube sus mínimos en un ciclo real de sincronización; y la semilla rechazada ahí. La tienda y el principal compartían la base de prueba.
  - En la primera entrega se repitieron las 89 de la Fase 7; en la ronda final, no. Tres se ajustaron porque Compras ya no consulta a la IA y porque ahora sí hay enlace a Resurtido.
