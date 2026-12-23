# ADR-016 — Fase 6: huecos de cifras y de lotes

Ver también: [[../Index]] · [[Decisiones/ADR-015-fase-5-mermas]] · [[Decisiones/ADR-014-fase-4-avanzado]] · [[Decisiones/ADR-013-fase-3-finanzas]]

**Fecha**: 2026-12-22
**Estado**: Implementado (un commit por punto; unido a `main` por fast-forward y subido)

## Contexto

Al cerrar la Fase 5 quedaron anotados huecos que podían mostrar cifras equivocadas o dejar los lotes sin cuadrar con la existencia. Son siete puntos:

| Punto | Qué | Commit |
|---|---|---|
| 1 | Las mermas de la tienda suben a la nube | `d11937c` |
| 2 | La devolución de la caja baja la cuenta por cobrar | `e8a5c89` |
| 3 | `/devoluciones` considera el descuento del renglón | `2204697` |
| 4 | Ventas del dashboard por día de la tienda | `c569eb7` |
| 5 | Los ajustes de conteo mueven los lotes | `39257cb` y `280883a` |
| 6 | Caducidad al volver a entrar a un lote; compras con lote repetido | `377dd2b` |
| 7 | Los lotes vacíos quedan AGOTADO; `updated_at` en el SQL directo | `58c2eac` y `3dbbc79` |

No hay permisos nuevos.

## Decisiones

### Mermas de la tienda (1)

- `mermas` entra a las tablas de subida. La merma tiene ahora `updatedAt`, y con esa fecha la tienda sabe qué subir. Una merma que ya subió y se cancela después vuelve a subir y cambia de estatus en la nube.
- El principal revisa que el id esté en el rango de la sucursal y que el almacén sea suyo, igual que con las ventas.
- El principal no cancela la merma de una tienda que se sincroniza: la tienda es dueña de su inventario y no se enteraría. Se cancela en la tienda.
- Si la tienda se reinstala, sus folios `S{n}-MR-…` siguen adelante, como los de venta.

### Devolución a crédito y con descuento (2 y 3)

- La caja y `/devoluciones` usan las mismas dos funciones: `aplicarDevolucionACredito` y `importeDevuelto`. Antes cada una tenía su cálculo y a cada una le faltaba algo distinto.
- A crédito, la devolución baja primero lo que se debe de esa venta y sólo el resto se le regresa al cliente. La caja avisa cuánto baja la deuda y cuánto efectivo se entrega.
- El descuento del renglón se reparte en proporción a lo devuelto, y el IVA va sobre lo ya descontado.
- `/devoluciones` guardaba en el IVA del renglón la tasa (16) y ahora guarda el importe, como la caja. Los renglones viejos conservan la tasa.

### Día del dashboard (4)

- Hoy, ayer y el mes empiezan a la medianoche de la tienda (`TZ_NEGOCIO`), como la merma y los reportes.
- La alerta de lotes vencidos ya no cuenta lotes vacíos.

### Ajustes de conteo (5)

- El faltante sale del lote elegido o, si no se elige, del que caduca antes. No se puede sacar de un lote más de lo que tiene.
- El sobrante entra al lote elegido o, si no se elige, sin lote y al último costo.
- Para un sobrante, la pantalla ofrece también los últimos lotes agotados.
- La lista de lotes fallaba al filtrar por producto o almacén, también en la pantalla de Lotes: los filtros llegaban como texto. Corregido.
- Un ajuste que toca varios lotes deja un movimiento por lote, cada uno a su costo.
- La pantalla de Inventario ajusta y traspasa desde el almacén de la tarjeta. Antes, sin filtro de almacén, siempre usaba el almacén 1.

### Caducidad al volver a entrar (6)

- Si entra mercancía a un lote que ya existe, se queda la caducidad más próxima. Así se vende primero y una caducidad corta no queda escondida.
- Si el lote ya estaba vacío, manda la caducidad de lo que entra.
- Recibir una compra con un número de lote repetido fallaba. Ahora se suma al lote, a costo promedio.

### Lotes vacíos y `updated_at` (7)

- El lote que se vacía queda `AGOTADO`; si le regresa mercancía, vuelve a `DISPONIBLE`.
- El SQL directo que movía lotes y existencias no cambiaba `updated_at`. La tienda sube por esa fecha, así que la nube se quedaba con cantidades viejas. Ahora todos lo mueven, y una prueba revisa que ningún `UPDATE` directo nuevo lo olvide.
- Se usa `NOW() AT TIME ZONE 'UTC'` porque la columna no tiene zona y Prisma guarda UTC. Con `NOW()` a secas la fecha quedaría seis horas atrás.

## Al actualizar una instalación

1. Primero el principal y luego las tiendas: un principal viejo rechaza la tabla `mermas`.
2. `npx prisma db push` en cada servidor (columna nueva en `mermas`, con valor por omisión).
3. `npx ts-node prisma/lotes-agotados.ts` en cada servidor. Pasa a `AGOTADO` los lotes vacíos y lista, sin tocarlos, los productos con más en lotes que en existencia. En una tienda, además, marca sus lotes y existencias para que suban otra vez.

## Límites conocidos

- **Descuadres viejos.** Los lotes que ya no coincidían con la existencia no se corrigen solos: hay que contar y ajustar.
- **Número de lote reutilizado.** Resuelto: si entra un número de lote cuya fila está vacía y con otra caducidad, la fila vieja se queda como `número·id` (AGOTADO) y la mercancía que regresa vuelve a ella con su caducidad.
- **Centavos en la caja.** Resuelto: cada devolución vale lo acumulado hasta ella menos lo acumulado antes, así que devolver de una en una suma lo mismo que devolver todo junto.
- **Movimientos simultáneos.** Resuelto: el ajuste bloquea la existencia y el lote (en el orden de `salida`), y el abono y la devolución a crédito bloquean las cuentas por cobrar antes de leer el saldo.
- **Tablero ejecutivo (BI).** Resuelto en la v3.3: usa el día de la tienda.
- **Pedidos.** Resuelto en la v3.3: surtir un pedido saca de los lotes por PEPS.
- **Devoluciones de la tienda.** Siguen como documento en la tienda; suben la mercancía y las mermas, no la devolución.
- **Crédito entre sucursales.** Resuelto en ADR-019: el saldo se comparte y cada cuenta se cobra donde se vendió.

## Pruebas

- Backend: 47 suites, 310 pruebas. Frontend: tsc limpio y 19 pruebas de vitest.
- Prueba de punta a punta: 24 de 24, con un principal y una tienda en copias desechables de la base.
- Navegador: el formulario de ajuste carga los lotes y ajusta el almacén de la tarjeta.
