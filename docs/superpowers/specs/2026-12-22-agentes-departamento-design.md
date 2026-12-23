# Agentes por departamento: diseño

**Fecha:** 2026-12-22. **Estado:** idea aprobada por el usuario en la conversación; este documento la fija por escrito.

**Cambio posterior (2026-12-23):** la elección de proveedor la reemplaza `2026-12-23-resurtido-design.md`. Compras ya no consulta a la IA, y los proveedores y mínimos se capturan en Productos → Resurtido. Abajo ya está corregido.

## Qué es y para qué

El ERP se dibuja como un grafo. Cada departamento es un nodo operado por su propio agente, y cada conexión dice a quién le puede pasar trabajo. Los agentes preparan; la persona autoriza.

La primera entrega es el resurtido: Almacén detecta lo que falta, Compras arma la orden, Finanzas revisa si hay dinero y Dirección (una persona) autoriza.

```
            [ Dirección: tú ]
                   ▲ autorizas
  [Ventas]    [Almacén] ──► [Compras] ──► [Finanzas] ──► Dirección
 (sin agente)
```

## Metas

- Un mapa donde se ve qué hace cada agente, qué tiene pendiente y qué ya hizo.
- Cada agente sólo ve y toca lo de su departamento, y sólo le pasa trabajo a los nodos conectados.
- Nada que mueva dinero, inventario o precios ocurre sin una persona.
- Queda registrado qué hizo cada agente, por qué, y si decidió la IA o las reglas.
- Se puede pausar un agente o todos, y el ERP sigue funcionando igual.

## Fuera de esta entrega

- Agentes de Ventas, precios, cobranza o nómina.
- Mandar la orden al proveedor o pagar.
- Dibujar conexiones nuevas desde la pantalla: el grafo se siembra en la base.
- Chat con los agentes.

## Lo que sería un fracaso

- Una orden aprobada sin que nadie la autorizara.
- Órdenes repetidas del mismo producto cada mañana.
- Una cantidad o un costo inventado por el modelo.

## Formas de construirlo

1. **Módulo dentro del ERP, con reglas que calculan e IA que elige (elegida).** Las cifras y el proveedor salen del código; en Almacén y Finanzas, la IA escoge entre opciones válidas y explica. Sin IA o sin internet, el flujo sigue con las reglas. A cambio, los agentes son menos libres.
2. **Agentes libres con herramientas.** El modelo decide qué consultar y qué crear. Es más flexible, pero cuesta más, es difícil de probar y puede equivocarse con cifras.
3. **Servicio aparte (LangGraph, n8n).** Trae el grafo hecho, pero agrega otro programa que instalar en cada equipo y duplica los permisos del ERP.

El usuario aprobó el comportamiento sobre el ERP; la elección técnica de la opción 1 es del autor.

El módulo `workflow` que ya existe no se usa: modela aprobaciones entre roles de personas, sin cola, reintentos ni bitácora.

## Cómo se comporta

### Grafo

- Nodos: `VENTAS`, `ALMACEN`, `COMPRAS`, `FINANZAS`, `DIRECCION`. `VENTAS` se ve gris, "Sin agente todavía". `DIRECCION` es la persona.
- Conexiones: `ALMACEN→COMPRAS`, `COMPRAS→FINANZAS`, `FINANZAS→DIRECCION`. Pasar trabajo sin conexión activa es un error.
- Los agentes nacen **en pausa**. El usuario los enciende.

### Flujo

- Arranca con el botón "Revisar ahora" o solo, todos los días a las 6:00 de la tienda.
- Un flujo por almacén. No arranca otro si ese almacén tiene uno en curso.
- **Almacén:**
  - Candidato: `puntoReorden > 0` y `actual − comprometida + en camino <= puntoReorden`. Incluye productos en cero.
  - En camino: lo no recibido de órdenes `BORRADOR`, `PENDIENTE_APROBACION`, `APROBADA` y `RECIBIDA_PARCIAL`.
  - Sugerido: lo que falta para llegar a `existenciaMaxima` si es mayor que el punto de reorden; si no, a dos veces el punto de reorden. Redondeado hacia arriba.
  - La IA puede quitar productos o bajar la cantidad, nunca por debajo de lo que falta para rebasar el punto de reorden, y pone la prioridad.
  - No vuelve a pedir un producto cuya orden de agente se canceló, o cuya solicitud de agente se rechazó, hace menos de 7 días.
  - Máximo 50 productos por flujo, primero los de menor cobertura.
  - Crea una solicitud de compra. Si no hay candidatos, el flujo termina `SIN_NOVEDAD`.
- **Compras:**
  - Vuelve a calcular lo que falta: quita lo que ya no hace falta y baja lo que sobra, nunca sube. Si la solicitud ya se rechazó, termina sin error.
  - Opciones por producto: proveedores activos ligados al producto. Se le pide al más barato de los preferidos y, si no hay preferidos, al más barato de todos. No interviene la IA. Si un no preferido es más barato, se avisa al autorizar y no se cambia solo.
  - Costo: último costo del proveedor; si es 0, último costo del inventario; si es 0, precio de compra.
  - Un producto sin proveedor o sin costo no entra a la orden: se lista como pendiente de capturar. Si no queda ninguno, la solicitud se cancela, para no acumular una cada mañana.
  - Crea una orden en `BORRADOR` por proveedor, con el IVA de cada producto.
- **Finanzas:**
  - Disponible = saldo de bancos en MXN − cuentas por pagar vencidas o que vencen en 30 días − órdenes aprobadas sin recibir − órdenes anteriores del mismo flujo.
  - `FAVORABLE` si después de la compra queda al menos la reserva; `CON_RESERVA` si queda entre 0 y la reserva, o si no hay cuentas bancarias capturadas; `DESFAVORABLE` si queda negativo.
  - La IA puede endurecer el dictamen, nunca suavizarlo.
  - Pasa la orden a `PENDIENTE_APROBACION` con su dictamen.
- **Dirección:** autoriza o rechaza cada orden, aunque el dictamen sea desfavorable. Usa los permisos que ya existen, `purchases.approve` y `purchases.cancel`. Rechazar pide motivo. También vale hacerlo desde la pantalla de Órdenes.

### Trabajo y fallas

- Lo que crea un agente, su bitácora y el aviso al siguiente se guardan en una sola transacción: reintentar no duplica.
- Tres intentos por tarea; después queda en `ERROR` con botón "Reintentar".
- Una tarea en proceso por más de 10 minutos regresa a la cola.
- Pausar deja la tarea en la cola. Si la pausa llega mientras el agente piensa, no se guarda nada.

### IA

- `AGENTES_IA`: `no` (por omisión), `ollama` o `claude`.
- `claude` manda a Anthropic nombres de productos y proveedores, existencias, totales de las órdenes y el dinero disponible. Por eso no se enciende solo. `ollama` no saca nada del equipo.
- La respuesta se valida contra las opciones y los límites. Si no sirve o tarda más de 120 s, deciden las reglas y la bitácora dice `REGLAS`.

### Permisos y sucursales

- Permisos nuevos: `agentes.read` (ver) y `agentes.update` (encender, pausar, revisar, reintentar, parámetros).
- Un usuario con tenant sólo ve y mueve lo de sus sucursales. Encender y pausar es general: lo hace sólo un usuario sin tenant.
- Cada agente firma con su propio usuario de sistema, que no puede iniciar sesión.
- Los agentes corren sólo en el servidor principal y se saltan las sucursales con servidor propio: ahí las compras viven en la tienda.

## Arreglos necesarios en Compras

- Aprobar sólo si la orden está en `BORRADOR` o `PENDIENTE_APROBACION`. Hoy se puede aprobar una cancelada.
- Aprobar y cancelar revisan la sucursal del usuario.
- Un producto con IVA 0 lleva IVA 0. Hoy `iva || 16` le pone 16 %.

## Límite conocido

La recepción de compra calculaba el IVA fijo en 16 %. Ya se arregló aparte (usa la tasa de la orden). Los límites vigentes están en el ADR-017.

## A criterio de quien construye

Colores, textos menores y acomodo dentro de las tarjetas, siguiendo las pantallas actuales.
