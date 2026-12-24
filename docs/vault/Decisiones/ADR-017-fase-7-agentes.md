# ADR-017 — Fase 7: agentes por departamento

Ver también: [[../Index]] · [[Decisiones/ADR-016-fase-6-huecos]] · [[Decisiones/ADR-014-fase-4-avanzado]] · [[Decisiones/ADR-006-aislamiento-multi-tenant]] · [[Decisiones/ADR-018-resurtido]]

**Fecha**: 2026-12-23
**Estado**: Implementado (rama `fase-7-agentes`). La elección de proveedor y su captura las cambió [[Decisiones/ADR-018-resurtido]]: Compras ya no consulta a la IA.

## Contexto

El resurtido dependía de que alguien revisara existencias, buscara proveedor, armara la orden y viera si alcanzaba el dinero. Ahora cada departamento tiene un agente que hace su parte y le pasa el trabajo al siguiente. La persona sólo autoriza o rechaza.

```
Almacén ──► Compras ──► Finanzas ──► Dirección (una persona)
```

Ventas aparece en el mapa, todavía sin agente.

| Parte | Dónde |
|---|---|
| Mapa y órdenes por autorizar | Reportería → Agentes (`/agentes`) |
| Motor: cola, grafo, reintentos, horario | `backend/src/agentes/motor.service.ts` |
| Un agente por archivo | `agente-almacen.ts`, `agente-compras.ts`, `agente-finanzas.ts` |
| Reglas de cálculo | `calculos.ts` |
| IA: Ollama, Claude o ninguna | `cerebro.service.ts` |

Permisos nuevos: `agentes.read` (ver) y `agentes.update` (encender, pausar, revisar, reintentar y ajustes). Autorizar y rechazar usan los que ya había: `purchases.approve` y `purchases.cancel`.

## Decisiones

### El código calcula y la IA elige

- Cantidades, costos, IVA, proveedor y dinero disponible salen siempre del código. La IA sólo escoge entre opciones válidas y explica.
- La IA opina en Almacén y en Finanzas. En Almacén devuelve sólo los cambios contra lo sugerido. En Finanzas puede endurecer un dictamen, nunca suavizarlo.
- Compras decide sólo con reglas (ADR-018).
- Si la respuesta se sale de las opciones, no es JSON o tarda más de 120 s, deciden las reglas. La bitácora dice en cada paso si fue `IA` o `REGLAS`.
- `AGENTES_IA` vale `no` si no se define. `claude` manda a Anthropic nombres de productos y proveedores, existencias, totales de las órdenes y el dinero disponible, así que hay que elegirlo a propósito. `ollama` no saca nada del equipo.

### Nada se mueve sin una persona

- Los agentes crean solicitudes y órdenes. No aprueban, no pagan, no reciben y no cambian existencias ni precios. Una prueba revisa que ningún archivo de `src/agentes` escriba `APROBADA`.
- Cada agente firma con su usuario de sistema, inactivo y sin contraseña válida. La autorización lleva el usuario de la persona.
- Los agentes nacen en pausa. Si se pausa uno mientras piensa, no se guarda nada y la tarea regresa a la cola sin gastar intento.

### Resurtido

- Se pide lo que está en su punto de reorden o abajo, contando lo que ya viene en camino. Por eso repetir la revisión no repite pedidos.
- Se pide hasta la existencia máxima («Llenar hasta») o, si está vacía, hasta dos veces el punto de reorden. Máximo 50 productos por revisión.
- Un producto rechazado no se vuelve a proponer en 7 días, se rechace su orden o su solicitud en Requisiciones. El plazo se cambia en el panel de Almacén (máximo 365 días).
- Compras vuelve a mirar existencias y órdenes en camino antes de comprar, con el mismo cálculo que Almacén (`resurtido.ts`). Quita lo que ya no hace falta y baja lo que sobra, pero nunca sube una cantidad. Así, una pausa larga o un reintento no duplica la compra.
- Compras le pide al más barato de los proveedores preferidos o, si no hay preferidos, al más barato de todos (ADR-018). Lo que no tiene proveedor o costo se lista por nombre, con enlace a Resurtido.
- Finanzas cuenta bancos en pesos, menos cuentas por pagar vencidas o a 30 días, menos lo aprobado sin recibir. Cada orden descuenta las anteriores del mismo flujo, pero no las órdenes por autorizar de otros flujos. La pantalla lo avisa y muestra la fecha y hora de la opinión.

### La solicitud en Requisiciones

- Aprobarla ahí no autoriza ninguna orden: Compras sigue y cada orden se autoriza aparte.
- Rechazarla antes de que haya órdenes termina el flujo sin error.
- Rechazarla con órdenes vivas se bloquea: hay que autorizar o rechazar sus órdenes en Compras o en Agentes. Las solicitudes que hacen las personas no cambian.

### Cola en PostgreSQL

- Lo que crea un agente, su bitácora y el aviso al siguiente se guardan en una sola transacción: reintentar no duplica.
- Dos servidores sobre la misma base no hacen dos veces una tarea. Cada tarea tomada lleva su hora, y sólo quien la tomó puede cerrarla.
- Candados de PostgreSQL evitan dos flujos del mismo almacén y folios repetidos.
- Tres intentos por tarea; después queda en error, con botón Reintentar. Una tarea de más de 10 minutos se da por interrumpida y vuelve a la cola.
- Reintentar una tarea vieja de Almacén o Compras se rechaza si el almacén ya tuvo otra revisión, porque pediría lo mismo dos veces. La de Finanzas sí se puede, y su error se queda en el mapa mientras alguna de sus órdenes siga en borrador.
- La revisión diaria corre a las 6:00 de la tienda (`TZ_NEGOCIO`).
- Los agentes corren sólo en el servidor principal y se saltan las sucursales con servidor propio.

### Ajustes a la IA después de medirla

> La tabla y el segundo punto son historia: miden la consulta de Compras, que se quitó con el ADR-018. Siguen vigentes `think: "low"` y el tamaño del contexto.

Se midió `gpt-oss:20b` en una GPU de 16 GB con 50 productos y 4 proveedores cada uno. Es el caso más grande que permite el tope.

| Consulta de Compras | Válidas | Segundos | Tokens (de 16,384) | Ahorro posible que encontró |
|---|---|---|---|---|
| Pensando sin límite | 5 de 7 | 76 a 121 | 13,721 a 16,384 | 78 a 92 % en las válidas |
| `think: "low"` | 8 de 8 | 4 a 42 | 9,329 a 11,679 | 0 a 100 % |
| `think: "low"` y el más barato ya calculado (*) | 6 de 6 | 22 a 28 | 10,895 a 11,324 | 100 % |

(*) Se midió dándole el más barato de todas las opciones. El código de entonces prefería a los proveedores con costo propio, y esa versión no se midió con 50 productos.

- Pensando sin límite, el modelo llenaba el contexto o rozaba los 120 s. Ahora se le pide `think: "low"`, sólo a los modelos `gpt-oss`, porque otros rechazan la petición.
- Pensando poco y sin más ayuda, dos veces contestó que el proveedor sugerido ya era el más barato, y no era cierto. Por eso el código le entregaba calculado cuál era el más barato.
- El contexto es de 16,384 tokens: con el que trae el modelo no cabe en 16 GB.

### Arreglos en Compras

- Sólo se aprueba una orden en borrador o pendiente de aprobación. Antes se podía aprobar una cancelada.
- Aprobar y cancelar revisan la sucursal del usuario.
- Un producto con IVA 0 lleva IVA 0 en la orden. Antes se le ponía 16 %. La recepción también usa la tasa de la orden.
- Cancelar una orden exige un motivo, también por la API.

## Al actualizar una instalación

Con sucursales de servidor propio, primero el principal. En cada tienda (`ERP_MODO=TIENDA`) sólo van respaldo, `npm ci`, `prisma generate`, `db push`, compilar y arrancar: **sin la semilla de agentes**. Los usuarios de sistema bajan del principal; si la tienda creara los suyos, el mismo nombre con otro id detendría la sincronización. La semilla se niega ahí, y `seed.ts` omite esa parte.

1. Respaldar la base y **detener el servidor**. Con el código nuevo y sin las tablas, el registro avisa que la cola no se pudo revisar.
2. En `backend/`: `npm ci`, `npx prisma generate` y `npx prisma db push`. Agrega cinco tablas `agentes_*` y no cambia las demás.
3. `npx ts-node prisma/seed-agentes.ts`, sólo en el principal. Crea el grafo, los usuarios de sistema y los permisos, y se los da al rol ADMIN. Se puede repetir: no cambia lo encendido ni los ajustes.
4. En `backend/.env`:

   | Variable | Valor |
   |---|---|
   | `AGENTES_IA` | `no`, `ollama` o `claude`. **Para esta instalación: `ollama`** |
   | `AGENTES_MODELO` | vacío usa `gpt-oss:20b` con Ollama y `claude-opus-5-6` con Claude |
   | `OLLAMA_URL` | `http://127.0.0.1:11434` |

5. Compilar y arrancar el servidor. Dar `agentes.read` a los roles que deban ver el mapa.
6. En Productos → Resurtido, capturar proveedores, costo y mínimos (ADR-018).
7. En Reportería → Agentes, encender Almacén, Compras y Finanzas.

En Docker, el contenedor aplica `db push` al arrancar. Falta sembrar: `docker compose exec backend npx ts-node prisma/seed-agentes.ts`. `AGENTES_IA`, `AGENTES_MODELO` y `OLLAMA_URL` se toman del entorno o de un `.env` junto al compose. Dentro del contenedor, `127.0.0.1` es el propio contenedor: el Ollama del equipo es `http://host.docker.internal:11434`, que ya es el valor por omisión.

`prisma/lotes-agotados.ts` es de la Fase 6 y no tiene que ver con los agentes: no hay que correrlo por esta actualización. Si la instalación viene de antes de la Fase 6, sigue también los pasos del ADR-016.

## Límites conocidos

- **Producto sin capturar.** Un producto nuevo nace con punto de reorden 0 y los agentes no lo ven hasta que se captura en Productos → Resurtido (ADR-018).
- **Recibir sin autorizar.** La recepción acepta órdenes que nadie ha aprobado y no revisa la sucursal. Ya era así.
- **Entregas incompletas.** Resuelto después de la v3.4: la orden queda `RECIBIDA_PARCIAL` mientras falte mercancía en algún renglón, sigue en Recepciones para recibir el resto y lo que falta cuenta como en camino. Si el proveedor ya no lo va a mandar, hay que cancelar la orden en Órdenes de Compra; si no, los agentes no vuelven a pedir ese producto. Un renglón en 0 en "A Recibir" ya no rechaza la recepción: no se manda.
- **"Generar OC Automáticas".** Ese botón de Compras ignora lo que ya viene en camino, así que puede duplicar lo que pidieron los agentes. Sus órdenes quedan en `BORRADOR`, sin botón para aprobarlas, y mientras sigan así los agentes las cuentan como en camino y no piden ese producto. Conviene no usarlo con los agentes encendidos; un borrador que estorbe se cancela en Órdenes de Compra.
- **Dinero contado dos veces.** Dos órdenes de flujos distintos pueden decir "Alcanza el dinero" con el mismo dinero. Es la fórmula del diseño.
- **Mercancía recibida sin factura.** Ya no está "por recibir" y todavía no es cuenta por pagar, así que Finanzas no la cuenta y ve más dinero del que hay.
- **Cuentas compartidas.** Un banco o una cuenta por pagar sin sucursal se ve completo en cada sucursal. Dos sucursales pueden recibir dictamen favorable sobre el mismo dinero.
- **Orden capturada a mano.** Compras la descuenta si se capturó antes de que empiece su turno. Sólo se escapa la que se captura en el instante en que Compras decide.
- **Error de Finanzas en un almacén que ya no participa.** Se ve en el mapa, pero no se puede reintentar. Se quita cancelando sus órdenes en Órdenes de Compra.
- **Sucursal que recibe servidor propio.** Si tenía un flujo en la cola, termina en el principal y hay que cancelar esa orden a mano.
- **Tenant sin sucursales.** Ve y mueve todo, sin restricción, igual que en los demás módulos (ADR-006).
- **Texto de la IA.** La explicación la escribe el modelo y puede traer una frase inexacta. Los montos que acompañan cada orden los pone el código.
- **GPU compartida.** Con ComfyUI abierto y 10 GB ocupados, aunque no esté generando, el modelo bajó de 62 a 5 tokens por segundo. Almacén contestó en 84 s con 50 productos, de los que 34.7 s fueron cargar el modelo. Compras ya no depende de la GPU. Para que la revisión de las 6:00 use IA, hay que cerrar ComfyUI o liberar su memoria.
- **Claude.** Está programado y probado con respuestas simuladas, no contra la API real.
- **Producto sin proveedor.** Si es lo único que falta, cada revisión deja una solicitud cancelada hasta que se le capture proveedor.

## Pruebas

Cifras de la entrega de la Fase 7. Las de después de Resurtido están en el [[Decisiones/ADR-018-resurtido]].

- Backend: 59 suites, 615 pruebas, y ESLint limpio. Frontend: tsc limpio y 46 pruebas de vitest.
- Punta a punta: 89 de 89 comprobaciones en una copia desechable de la base, con PostgreSQL 18 y el servidor en el puerto 3100. Existencias, movimientos, bancos, cuentas por pagar, lotes y productos quedaron idénticos antes y después.
  - 31 por la API: totales al centavo, IVA 0, no repetir pedidos, permisos y sucursales.
  - 19 de concurrencia con dos servidores: 20 "Revisar ahora" simultáneos dan un flujo, 18 tareas se hicieron una sola vez, folios distintos con dos almacenes a la vez, pausa a media tarea, y servidor apagado a la fuerza y recuperado sin duplicar órdenes.
  - 22 de la revisión final: compra a mano mientras la solicitud espera, aprobar o rechazar la solicitud antes y después de que haya órdenes, carreras entre ambas, y errores de Finanzas que siguen a la vista tras un flujo posterior.
  - 17 de pantalla y de Ollama inaccesible (deciden las reglas y el flujo termina).
- Ollama, cuando Compras todavía lo consultaba: con 4 productos, el flujo completo decidió con IA en los tres agentes. Con 50 productos, el flujo completo se corrió antes del último ajuste de Compras; ese ajuste se midió con la consulta de Compras sola (tercer renglón de la tabla).
- Horario: quedó registrado a las 6:00 de Chihuahua, y al dispararlo a mano abrió un flujo por almacén y ninguno al repetirlo.
