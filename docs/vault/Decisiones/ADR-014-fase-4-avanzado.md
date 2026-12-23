# ADR-014 — Fase 4: precios, paquetes, transformaciones, reportes, equipo de caja, app del celular y sucursales sin internet

Ver también: [[../Index]] · [[Decisiones/ADR-013-fase-3-finanzas]] · [[Decisiones/ADR-012-fase-2-reparto]]

**Fecha**: 2026-12-22
**Estado**: Implementado (rama `fase-4-avanzado`, un commit por punto)

## Contexto

La Fase 4 cierra los 21 módulos que el ERP no tenía y el CRM Abarrotera sí. Son siete puntos:

| Punto | Qué | Commit |
|---|---|---|
| 17 | Listas de precios por cliente e historial de precios | `0611c09` |
| 18 | Paquetes con vigencia y máximo por venta | `5df4ac0` |
| 7 | Transformaciones (partir, seleccionar, armar) | `52fc523` |
| 9 | Filtro avanzado en reportes y "Mis filtros" | `7596f15` |
| 6 | Equipo de la caja: báscula, cajón, tickets, etiquetas | `9b00f69` |
| 21 | App del celular para chofer y vendedor, sin señal | `796f7af` |
| 3 | Sucursal con servidor propio que vende sin internet | `94eda5a` |

Permisos nuevos en el seed: `precios.*` y `transformaciones.*`. La sincronización usa los permisos que ya existían (`configuracion.read` / `configuracion.update`, y `cortes.close` para ver el estado y sincronizar desde la tienda).

## Decisiones

### Precios (17)

- Una lista tiene renglones por cantidad mínima (precio por volumen) y un precio base para lo que no está en la lista. Cada cliente tiene, como mucho, una lista.
- `POST /precios/resolver` es el único lugar que decide el precio. Lo usan la caja, los pedidos, las cotizaciones y la app del celular. Un precio escrito a mano en la caja se respeta.
- Cada cambio de precio (producto, lista o cambio masivo) deja historial con usuario, motivo y diferencia.

### Paquetes (18)

- Un producto compuesto no tiene existencia propia. Al venderlo salen sus componentes por PEPS, y `VentaDetalleComponente` guarda qué lotes salieron.
- El paquete tiene vigencia (desde/hasta) y un máximo por venta, sumando todos los renglones de esa venta.
- `Venta.almacenId` guarda de dónde salió la mercancía. Cancelar y devolver regresan a ese almacén, que en reparto es la camioneta. Una sola rutina (`regresarDetalle`) sirve a la cancelación y a las dos devoluciones.

### Transformaciones (7)

- Las entradas salen por PEPS. Su costo se reparte entre las salidas por cantidad o por participación; la última salida se lleva el redondeo.
- Cada salida entra como lote nuevo, con el folio como número de lote y la caducidad de lo primero que entró.
- La merma no se descuenta aparte: sube el costo por unidad de lo que sale.
- No se puede cancelar si ya se movió algo de lo producido.

### Reportes (9)

- Los filtros son condiciones de campo, condición y valor, combinadas con "todas" o "alguna". Comparan sin acentos y usan el día de la tienda, no el día UTC.
- Cada usuario guarda filtros con nombre por reporte ("Mis filtros"). No guardan fechas, y sólo su dueño los ve.

### Equipo de la caja (6)

- Etiquetas de báscula: EAN-13 que empieza con 2, con PLU de 4, 5 o 6 dígitos y peso en gramos o importe en centavos. Un solo endpoint (`/pospdv/equipo/codigo/:codigo`) lee tanto etiquetas como códigos normales.
- Báscula serie, cajón e impresión sin diálogo funcionan en la app de escritorio (Electron + PowerShell). En el navegador, la impresión usa el diálogo normal.
- Abrir el cajón sin venta pide PIN de supervisor y queda registrado en autorizaciones.
- Las etiquetas de anaquel usan Code 128 generado en el equipo, así que funcionan sin internet.

### App del celular (21)

- `GET /movil/arranque` baja lo que el teléfono necesita. `POST /movil/sincronizar` aplica operaciones hechas sin señal; cada una trae un uuid del teléfono y se aplica una sola vez (tabla `operaciones_movil`).
- Si una operación rompe una regla de negocio queda RECHAZADA y no se reintenta. Si falla el servidor, se suelta el uuid y se reintenta.
- El precio lo pone el servidor, no el teléfono. Un chofer sólo atiende sus propias rutas.
- App Flutter en `mobile/` (ver `mobile/README.md`). Guarda los datos en SQLite y sincroniza al volver la red y cada 2 minutos.

### Sucursal con servidor propio (3)

- **Dos modos.** `ERP_MODO=NUBE` es el principal y el valor por omisión. `ERP_MODO=TIENDA` es el servidor local de una sucursal y necesita `ERP_SUCURSAL_ID`, `ERP_NUBE_URL` y `ERP_SYNC_TOKEN`; sin ellos no arranca. La base de la tienda empieza vacía (sólo `prisma db push`, sin seed).
- **Bajada (principal → tienda).** Bajan los catálogos: tenants, sucursales, almacenes, cajas, unidades, categorías, marcas, proveedores, permisos, roles, usuarios (con su contraseña y PIN), productos y componentes, listas de precios, clientes, motivos y métodos de pago.
  - Cada fila se guarda en la tienda con el mismo id.
  - Las tablas con `updatedAt` bajan por cursor (fecha, id). Las que no lo tienen bajan completas cada vez.
  - En las tablas de relación y en los renglones de lista de precios, lo que se borró en el principal también se borra en la tienda.
  - El principal no pisa en la tienda el saldo de los clientes ni los datos de sesión de los usuarios.
  - La primera bajada también trae los lotes y existencias del almacén de la tienda. Desde ahí, ese inventario es de la tienda.
- **Subida (tienda → principal).** En este orden: clientes nuevos, lotes, ventas (con renglones, componentes y pagos), movimientos, existencias y cortes.
  - El principal guarda todo con el id de la tienda, como upsert o "crear si no existe". Repetir un envío no duplica nada.
  - Cada ciclo empieza 2 minutos (o 200 ids) antes de su cursor, para no perder filas de transacciones largas.
  - El cliente que sube toma la fecha del principal, para que baje a las demás tiendas aunque el reloj de la tienda vaya atrasado.
- **Ids sin choques.** Cada sucursal tiene un rango de 10 millones: la sucursal *n* empieza en 2 000 000 000 − *n* × 10 000 000. Al arrancar, la tienda mueve todas sus secuencias a su rango.
- **Folios sin choques.** Los folios de la tienda llevan el prefijo `S{n}-`; aplica en `siguienteFolio`, que ahora usan también la caja y ventas.
- **Base de la tienda reinstalada.** En la primera bajada, el principal le dice a la tienda su id más alto por tabla y su último folio. Así no repite un id, que pisaría una venta vieja en el principal.
- **Seguridad.**
  - Cada tienda tiene un token que el principal guarda sólo como hash sha256 y muestra una sola vez.
  - El principal revisa que cada fila sea de la sucursal del token, de sus almacenes y de su rango de ids.
  - Sólo acepta columnas, comparadas contra el esquema de Prisma. Una relación anidada, por ejemplo cambiar un usuario a través de una venta, se descarta, y un objeto en una columna que no es Json se rechaza.
- **Qué no se edita en la tienda.** Catálogos, usuarios, contraseñas, PIN y la edición de clientes responden 403 `EDITAR_EN_PRINCIPAL`. Dar de alta un cliente sí se permite, y también capturar el Resurtido de un producto (mínimos y proveedores, [[Decisiones/ADR-018-resurtido]]).
- **Cada cuánto.** La tienda sincroniza al arrancar y luego cada `ERP_SYNC_SEGUNDOS` (60 por omisión). También hay un botón "Sincronizar ahora". Al final de cada ciclo avisa al principal cuánto le queda por subir y su último error.
- **Pantalla Configuración > Sincronización.**
  - En el principal: cada sucursal con su estado (Al día, Con retraso, Sin conexión, Con error, Desactivada) y botones para generar el token o desactivar la tienda.
  - En la tienda: su estado y el botón "Sincronizar ahora".
- **Error corregido de paso.** La caja tomaba la mercancía del almacén cuyo id era igual al de la sucursal. Eso sólo funcionaba en la sucursal 1; en la 2 salía de la camioneta de la sucursal 1. Ahora usa el almacén PRINCIPAL de su sucursal, o, si no tiene, otro suyo que no sea camioneta.

## Límites conocidos

- **Crédito entre sucursales.** Las ventas a crédito de una tienda dejan su cuenta por cobrar y el saldo del cliente sólo en la tienda; no se comparten.
- **Documentos que se quedan en la tienda.** Devoluciones, cotizaciones, compras y traspasos se quedan como documento en la tienda, aunque sus movimientos de inventario sí suben.
- **Mercancía hacia una tienda.** No se debe mover inventario hacia el almacén de una tienda desde el principal: la entrada se captura en la tienda.
- **Código de cliente repetido.** Si un cliente dado de alta en la tienda repite el código de otro, la subida se detiene con error hasta corregirlo.
- **Configuración general.** La configuración general (margen, báscula, cajón) es de cada servidor y no se sincroniza.
- **Precios de demo.** Los productos de demo tienen `precioMenudeo` en 0; sólo tienen precio de mayoreo. Es un dato del seed de junio, no de esta fase.

## Pruebas

- Backend: 37 suites, 262 pruebas. Lo nuevo de sincronización está en `src/sync/sync.spec.ts` (27 pruebas).
- Frontend: tsc limpio y 19 pruebas de vitest.
- App del celular: 13 pruebas de Flutter y `flutter analyze` limpio.
- Pruebas de punta a punta contra la base de demo:
  - Puntos 6 y 21: 32/32 y 34/34.
  - Punto 3: 59/59, con dos servidores (3100 el principal y 3101 la tienda, con base propia) y un proxy que se apaga para simular la falta de internet. Cubre venta y cancelación sin internet, que repetir no duplica, los rechazos y la reinstalación de la base de la tienda.
- Revisión en el navegador de cada pantalla nueva, incluida la tienda sin conexión y su recuperación.
