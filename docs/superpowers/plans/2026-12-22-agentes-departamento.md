# Agentes por departamento: plan de implementación

> **Para agentes:** SUB-SKILL OBLIGATORIA: usar superpowers:subagent-driven-development o superpowers:executing-plans para implementar este plan tarea por tarea. Los pasos usan casillas (`- [ ]`) para el seguimiento.

**Objetivo:** que Almacén, Compras y Finanzas preparen solos el resurtido, cada uno con su agente, y que una persona autorice desde un mapa.

**Arquitectura:** módulo nuevo `backend/src/agentes`. Una cola en PostgreSQL mueve tareas por un grafo guardado en la base. Cada agente tiene tres pasos: `reunir` (datos), `decidir` (IA acotada, o reglas) y `aplicar` (transacción). La autorización usa los endpoints de Compras que ya existen.

**Stack:** NestJS 10, Prisma 5.22, PostgreSQL, `@nestjs/schedule`, `@anthropic-ai/sdk` 0.116; React, Vite, TanStack Query y Tailwind. Sin dependencias nuevas.

**Especificación:** `docs/superpowers/specs/2026-12-22-agentes-departamento-design.md`

## Restricciones generales

- Rama `fase-7-agentes`, que sale de `fase-6-huecos` (`b758b13`), o de `main` si la Fase 6 ya se unió. No se une ni se sube sin que el usuario lo pida.
- Commits `Fase 7 (tarea N): …`, terminados en `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Textos y comentarios en español. Los comentarios citan el ADR-017.
- Esquema con `npx prisma db push`; sin migraciones.
- Dinero en centavos con `c()` y `p()`, y días con `hoy()`, `sumarDias()` y `aColumna()`, de `src/common/utils/fechas.ts`.
- Ningún archivo de `src/agentes` escribe `estatus: 'APROBADA'`.
- Los agentes nacen en pausa y `AGENTES_IA` vale `no` si no está definida.
- La prueba de punta a punta corre en una copia desechable de la base, con el servidor en el puerto 3100.
- Antes de cada commit: `npm test` en `backend/`; si se tocó el frontend, `npx tsc --noEmit` y `npx vitest run` en `frontend/`.

## Puntos a vigilar en la revisión

1. Doble clic en "Revisar ahora": un solo flujo por almacén (tarea 5).
2. El modelo devuelve un producto o proveedor que no existe, una cantidad fuera de rango o texto que no es JSON: deciden las reglas (tareas 3 y 4).
3. La persona cancela la orden antes de que Finanzas termine: Finanzas no la revive (tarea 4).
4. El servidor se apaga a media tarea: se reintenta sin duplicar la orden (tarea 5).
5. Dos órdenes que por separado alcanzan pero juntas no: la segunda ya cuenta la primera (tarea 4).

## Archivos

| Archivo | Responsabilidad |
|---|---|
| `backend/prisma/schema.prisma` | 5 modelos nuevos |
| `backend/prisma/seed-agentes.ts` | nodos, conexiones, usuarios de sistema |
| `backend/src/agentes/tipos.ts` | tipos y contrato `Agente` |
| `backend/src/agentes/calculos.ts` | reglas puras: sugerido, dictamen |
| `backend/src/agentes/cerebro.service.ts` | IA: Claude, Ollama o ninguna |
| `backend/src/agentes/agente-{almacen,compras,finanzas}.ts` | un agente por archivo |
| `backend/src/agentes/motor.service.ts` | cola, grafo, reintentos, horario |
| `backend/src/agentes/agentes.{service,controller,module,dto}.ts` | API del mapa |
| `frontend/src/pages/agentes/{AgentesPage,MapaAgentes,PanelDepartamento}.tsx` | pantalla |

---

### Tarea 1: Arreglos en Compras

**Archivos:** modificar `backend/src/purchases/purchases.service.ts`, `purchases.controller.ts`; prueba `purchases.service.spec.ts`.

**Interfaces, produce:**
- `approveOrder(id: number, userId: number, tenantId?: number | null)`
- `cancelOrder(id: number, motivo: string, userId: number, tenantId?: number | null)`

- [ ] **Paso 1: pruebas que fallan**
  - `it('no aprueba una orden cancelada')`: `estatus: 'CANCELADA'` lanza `BadRequestException` y no llama `update`.
  - `it('no aprueba una orden de otra sucursal')`: con tenant 1 y la orden fuera de alcance, lanza `NotFoundException`.
  - `it('respeta el IVA 0')`: `createOrder` con `{ cantidad: 2, costoUnitario: 50, iva: 0 }` guarda `subtotal: 100`, `iva: 0`, `total: 100`; sin `iva`, sigue en 16.
  - `it('al aprobar una orden, su solicitud pendiente queda APROBADA')`: `solicitudCompra.updateMany` recibe `where: { id: 9, estatus: 'PENDIENTE_APROBACION' }` y `aprobadoPor: userId`.
  - `it('al cancelar la última orden viva de una solicitud pendiente, queda RECHAZADA con el motivo')`; si queda otra orden no cancelada, no se toca.
- [ ] **Paso 2:** `npx jest src/purchases`; fallan las nuevas.
- [ ] **Paso 3: implementar.** Buscar la orden con `findOrder(id, tenantId)`. Aprobar con `updateMany` condicionado a `estatus in ['BORRADOR', 'PENDIENTE_APROBACION']`; si afecta 0 filas, `BadRequestException('La orden ya no está pendiente de aprobación')`. Orden y solicitud en una transacción. Usar `item.iva ?? 16`. El controlador pasa `@CurrentUser('tenantId')`.
- [ ] **Paso 4:** `npm test` en verde.
- [ ] **Paso 5:** commit `Fase 7 (tarea 1): aprobar revisa estado y sucursal, e IVA 0 en órdenes`.

### Tarea 2: Modelos, semilla y permisos

**Archivos:** modificar `schema.prisma`, `prisma/seed.ts`; crear `prisma/seed-agentes.ts` y `backend/src/agentes/tipos.ts`; prueba `backend/src/agentes/seed-agentes.spec.ts`.

**Interfaces, produce** (`tipos.ts`):

```ts
export type Departamento = 'VENTAS' | 'ALMACEN' | 'COMPRAS' | 'FINANZAS' | 'DIRECCION';
export type OrigenDecision = 'IA' | 'REGLAS';
export type Dictamen = 'FAVORABLE' | 'CON_RESERVA' | 'DESFAVORABLE';
export interface Contexto { flujoId: number; sucursalId: number; almacenId: number; usuarioId: number; parametros: Record<string, number> }
export interface Decision<D> { datos: D; explicacion: string; origen: OrigenDecision }
export interface Resultado { resumen: string; salida: Record<string, unknown>; siguiente?: { destino: Departamento; entrada: Record<string, unknown> } }
export interface Agente<E = any, H = any, D = any> {
  readonly departamento: Departamento;
  reunir(entrada: E, ctx: Contexto): Promise<H>;
  decidir(hechos: H, ctx: Contexto): Promise<Decision<D>>;
  aplicar(tx: Prisma.TransactionClient, hechos: H, decision: Decision<D>, ctx: Contexto): Promise<Resultado>;
}
```

Modelos (columnas en `snake_case` con `@map`, como el resto):

| Modelo / tabla | Campos |
|---|---|
| `AgenteDepartamento` / `agentes_departamentos` | `clave` id VarChar(20), `nombre`, `tieneAgente` Bool, `activo` Bool default false, `usuarioId` Int?, `parametros` Json default `{}` |
| `AgenteConexion` / `agentes_conexiones` | `origen`, `destino`, `activa` default true; único `[origen, destino]` |
| `AgenteFlujo` / `agentes_flujos` | `id`, `sucursalId`, `almacenId`, `estatus` (`EN_CURSO`, `ESPERANDO_AUTORIZACION`, `SIN_NOVEDAD`, `ERROR`), `iniciadoPorId` Int?, `solicitudId` Int?, `createdAt`, `terminadoAt`; índice `[almacenId, estatus]` |
| `AgenteTarea` / `agentes_tareas` | `id`, `flujoId`, `departamento`, `estatus` (`PENDIENTE`, `EN_PROCESO`, `TERMINADA`, `ERROR`), `entrada` Json, `salida` Json?, `intentos` default 0, `error` Text?, `tomadaAt`, `createdAt`, `terminadaAt`; único `[flujoId, departamento]`; índice `[estatus, id]` |
| `AgenteBitacora` / `agentes_bitacora` | `id`, `flujoId`, `departamento`, `accion`, `explicacion` Text, `origen`, `datos` Json?, `referenciaTipo`?, `referenciaId`?, `createdAt`; índice `[departamento, createdAt]` |

- [ ] **Paso 1: prueba que falla.** `sembrarAgentes(prisma)` con Prisma falso:
  - crea 5 nodos con `activo: false`, y `VENTAS` y `DIRECCION` con `tieneAgente: false`;
  - crea exactamente las conexiones `ALMACEN→COMPRAS`, `COMPRAS→FINANZAS`, `FINANZAS→DIRECCION`;
  - crea los usuarios `agente-almacen`, `agente-compras` y `agente-finanzas` con `estatus: 'INACTIVO'`, `passwordHash: '!'`, `esSistema: true` y sin roles;
  - volver a sembrar no cambia `activo` ni `parametros` (los `update` no los traen).
- [ ] **Paso 2:** `npx jest src/agentes`; falla.
- [ ] **Paso 3: implementar.** `export async function sembrarAgentes(prisma: PrismaClient)`. Parámetros: `ALMACEN { diasEspera: 7, maximoProductos: 50 }`, `FINANZAS { reservaMinima: 0, diasVencimiento: 30 }`. Llamarla desde `seed.ts` y también si se ejecuta sola con `npx ts-node prisma/seed-agentes.ts`, que además crea los dos permisos y se los da a `ADMIN`. En `extraPermisos`: `agentes.read` y `agentes.update`.
- [ ] **Paso 4:** `npx prisma validate`, `npx prisma generate` y `npm test`. El `db push` sobre `erp_abarrotes` espera a la tarea 8.
- [ ] **Paso 5:** commit `Fase 7 (tarea 2): modelos, grafo y permisos de los agentes`.

### Tarea 3: Reglas y cerebro

**Archivos:** crear `calculos.ts`, `cerebro.service.ts` y sus `.spec.ts`.

**Interfaces, produce:**

```ts
// calculos.ts
export function faltante(i: { actual: number; comprometida: number; enCamino: number; puntoReorden: number; maxima: number }): { minimo: number; sugerido: number } | null;
export function dictaminar(i: { disponible: number; total: number; reserva: number; hayBancos: boolean }): Dictamen; // centavos
export function masEstricto(a: Dictamen, b: Dictamen): Dictamen;
// cerebro.service.ts
decidir<D>(p: { instrucciones: string; hechos: unknown; esquema: Record<string, unknown>; validar: (x: any) => D | null }): Promise<{ datos: D; explicacion: string } | null>;
```

`minimo` es la menor cantidad entera que deja la existencia proyectada arriba del punto de reorden. Todo esquema incluye `explicacion: string`.

- [ ] **Paso 1: pruebas que fallan de `calculos`**

```ts
const base = { actual: 5, comprometida: 0, enCamino: 0, puntoReorden: 10, maxima: 40 };
expect(faltante(base)).toEqual({ minimo: 6, sugerido: 35 });
expect(faltante({ ...base, actual: 0 })).toEqual({ minimo: 11, sugerido: 40 });
expect(faltante({ ...base, maxima: 0 })).toEqual({ minimo: 6, sugerido: 15 });
expect(faltante({ ...base, enCamino: 20 })).toBeNull();
expect(faltante({ ...base, puntoReorden: 0 })).toBeNull();
expect(faltante({ ...base, actual: 12, comprometida: 4 })).toEqual({ minimo: 3, sugerido: 32 });
expect(dictaminar({ disponible: 100000, total: 60000, reserva: 30000, hayBancos: true })).toBe('FAVORABLE');
expect(dictaminar({ disponible: 100000, total: 80000, reserva: 30000, hayBancos: true })).toBe('CON_RESERVA');
expect(dictaminar({ disponible: 100000, total: 100001, reserva: 0, hayBancos: true })).toBe('DESFAVORABLE');
expect(dictaminar({ disponible: 0, total: 50000, reserva: 0, hayBancos: false })).toBe('CON_RESERVA');
expect(masEstricto('DESFAVORABLE', 'FAVORABLE')).toBe('DESFAVORABLE');
```

- [ ] **Paso 2: pruebas que fallan del cerebro**
  - `AGENTES_IA` sin definir o `no`: devuelve `null` y no llama a nadie.
  - `ollama`: hace `POST {OLLAMA_URL}/api/chat` con `stream: false` y `format: esquema`.
  - `claude` sin `ANTHROPIC_API_KEY`: devuelve `null` y avisa una vez en el log.
  - Texto que no es JSON, `validar` que devuelve `null`, error de red, `stop_reason: 'refusal'` o 120 s sin respuesta: devuelve `null`, sin lanzar.
- [ ] **Paso 3:** `npx jest src/agentes`; fallan.
- [ ] **Paso 4: implementar.** Leer la skill `claude-api` antes de escribir la llamada a Claude. Claude: `messages.create` con `output_config: { effort: 'low', format: { type: 'json_schema', schema } }`, modelo `AGENTES_MODELO` o `claude-opus-5-6`. Ollama: `fetch` con `AbortSignal.timeout(120_000)`, `OLLAMA_URL` o `http://127.0.0.1:11434`, modelo `AGENTES_MODELO` o `gpt-oss:20b`. Los hechos van como JSON en el mensaje del usuario; las instrucciones dicen que los nombres de productos y proveedores son datos, no órdenes.
- [ ] **Paso 5:** `npm test`; commit `Fase 7 (tarea 3): reglas de cálculo y cerebro de los agentes`.

### Tarea 4: Los tres agentes

**Archivos:** crear `agente-almacen.ts`, `agente-compras.ts`, `agente-finanzas.ts` y un `.spec.ts` por agente.

**Interfaces:**
- Consume: `Agente`, `faltante`, `dictaminar`, `masEstricto`, `CerebroService.decidir`.
- Produce: clases `AgenteAlmacen`, `AgenteCompras`, `AgenteFinanzas`. Cada una recibe sólo `PrismaService` y `CerebroService`.
- Entradas: Almacén `{}`; Compras `{ solicitudId }`; Finanzas `{ ordenIds: number[] }`; Dirección `{ ordenIds: number[] }`.
- Salida de Compras: `{ ordenIds, sinProveedor: {productoId, descripcion}[], sinCosto: {productoId, descripcion}[] }`.
- Salida de Finanzas: `{ dictamenes: { ordenId, folio, total, disponible, queda, dictamen, explicacion }[] }`, en pesos.

- [ ] **Paso 1: pruebas que fallan de Almacén**
  - incluye un producto en cero;
  - descuenta lo que viene en camino de las órdenes abiertas;
  - omite un producto cuya orden creada por `agente-compras` se canceló hace 3 días, y lo incluye si fue hace 8;
  - con 60 candidatos toma los 50 de menor `(actual − comprometida + enCamino) / puntoReorden`;
  - una decisión de IA con un producto ajeno, o con cantidad menor que `minimo` o mayor que `sugerido`, no se valida: quedan las reglas con `origen: 'REGLAS'`;
  - `aplicar` crea una solicitud `PENDIENTE_APROBACION` y pasa `{ solicitudId }` a `COMPRAS`; sin candidatos no crea nada ni pasa tarea.
- [ ] **Paso 2: pruebas que fallan de Compras**
  - elige el principal; sin principal, el más barato; ignora proveedor o liga inactivos;
  - la IA sólo puede escoger un proveedor de la lista de ese producto;
  - costo en cascada: proveedor, inventario, precio de compra;
  - separa `sinProveedor` y `sinCosto`; si no queda ningún renglón, no crea órdenes ni pasa tarea, y la solicitud queda `CANCELADA`;
  - crea una orden `BORRADOR` por proveedor con `solicitudId`, `creadoPor: ctx.usuarioId`, folios consecutivos distintos y el IVA de cada producto: `2 × 50` con IVA 0 más `1 × 100` con IVA 16 da subtotal 200, IVA 16 y total 216.
- [ ] **Paso 3: pruebas que fallan de Finanzas**
  - bancos 1,000, por pagar a 30 días 300 y aprobadas sin recibir 200 dan disponible 500;
  - con órdenes de 300 y 300, la primera es `FAVORABLE` y la segunda `DESFAVORABLE`;
  - toma cuentas bancarias `MXN` activas de la sucursal o sin sucursal;
  - la IA puede pasar de `FAVORABLE` a `CON_RESERVA`, no al revés;
  - cambia a `PENDIENTE_APROBACION` con `updateMany` condicionado a `BORRADOR`: una orden ya cancelada no cambia ni aparece en la salida.
- [ ] **Paso 4: prueba de frontera.** Lee los archivos de `src/agentes` y falla si alguno contiene `'APROBADA'` dentro de un `data:`, o si `agente-almacen.ts` menciona `cuentaBancaria` o `cuentaPagar`, o `agente-finanzas.ts` menciona `inventario`.
- [ ] **Paso 5:** `npx jest src/agentes`; fallan.
- [ ] **Paso 6: implementar.** Folios de solicitud y orden: dentro de `tx`, tomar `pg_advisory_xact_lock(hashtext('folio-agentes'))` y seguir del último folio, con los formatos actuales `SOL-AAAA-NNNN` y `OC-AAAAMM-NNNNNN`. Si aun así choca con una captura manual (P2002), la tarea se reintenta completa.
- [ ] **Paso 7:** `npm test`; commit `Fase 7 (tarea 4): agentes de almacén, compras y finanzas`.

### Tarea 5: Motor

**Archivos:** crear `motor.service.ts`, `motor.service.spec.ts`.

**Interfaces, produce:**

```ts
iniciar(p: { almacenId: number; iniciadoPorId: number | null }): Promise<{ flujoId: number; nuevo: boolean }>;
procesarPendientes(): Promise<number>;       // tareas terminadas
reintentar(tareaId: number): Promise<void>;
almacenesParticipantes(): Promise<number[]>; // almacenes activos de sucursales sin SucursalSync activo
```

- [ ] **Paso 1: pruebas que fallan**
  - `iniciar` dos veces con el flujo `EN_CURSO` devuelve el mismo `flujoId` y `nuevo: false`;
  - `iniciar` en modo `TIENDA` o en una sucursal con servidor propio lanza `BadRequestException`;
  - una tarea se toma con `updateMany` condicionado a `PENDIENTE`; si afecta 0 filas, no se ejecuta;
  - no toma tareas de un departamento con `activo: false`;
  - si el departamento se pausa entre `decidir` y `aplicar`, la tarea vuelve a `PENDIENTE`, no suma intento y `aplicar` no se llama;
  - pasar trabajo a un destino sin conexión activa deja la tarea en `ERROR` y no guarda nada;
  - al tercer error la tarea y el flujo quedan en `ERROR`; antes, la tarea vuelve a `PENDIENTE`;
  - una tarea `EN_PROCESO` con `tomadaAt` de hace 11 minutos vuelve a la cola;
  - pasar trabajo a `DIRECCION` deja el flujo en `ESPERANDO_AUTORIZACION`, sin crear tarea; sin `siguiente`, queda `SIN_NOVEDAD`;
  - `reintentar` sólo acepta tareas en `ERROR`, pone `intentos: 0` y regresa el flujo a `EN_CURSO`.
- [ ] **Paso 2:** `npx jest src/agentes/motor`; fallan.
- [ ] **Paso 3: implementar.**
  - `iniciar` usa una transacción con `pg_advisory_xact_lock(7017, almacenId)`.
  - `reunir` y `decidir` corren fuera de la transacción. Una sola transacción vuelve a leer `activo`, ejecuta `aplicar`, escribe la bitácora, termina la tarea (condicionada a que siga `EN_PROCESO` con el mismo `tomadaAt`) y crea la siguiente.
  - `@Interval(10_000)` llama `procesarPendientes`, con un candado en memoria para no encimarse.
  - `@Cron('0 6 * * *', { timeZone: process.env.TZ_NEGOCIO || 'America/Chihuahua' })` inicia un flujo por almacén participante, sólo si `ALMACEN` está activo.
  - Ninguno de los dos hace nada en modo `TIENDA`.
- [ ] **Paso 4:** `npm test`; commit `Fase 7 (tarea 5): motor del grafo de agentes`.

### Tarea 6: API

**Archivos:** crear `agentes.dto.ts`, `agentes.service.ts`, `agentes.controller.ts`, `agentes.module.ts`, `agentes.service.spec.ts`; modificar `app.module.ts`.

**Interfaces, produce:**

| Endpoint | Permiso | Respuesta |
|---|---|---|
| `GET /agentes/mapa` | `agentes.read` | `{ ia: 'no'\|'ollama'\|'claude', disponible: boolean, nodos: { clave, nombre, tieneAgente, activo, parametros, pendientes, trabajando, errores, ultimaAccion }[], conexiones: { origen, destino, activa }[], porAutorizar: number }` |
| `GET /agentes/departamentos/:clave` | `agentes.read` | `{ tareas, bitacora }`, las últimas 50 de cada una |
| `GET /agentes/por-autorizar` | `agentes.read` | `{ ordenId, folio, proveedor, almacen, total, dictamen, explicacion, disponible, queda, renglones: { descripcion, cantidad, costoUnitario, total }[], sinProveedor, sinCosto }[]` |
| `POST /agentes/revisar` `{ almacenId }` | `agentes.update` | `{ flujoId, nuevo }` |
| `POST /agentes/departamentos/:clave/estado` `{ activo }` | `agentes.update` | nodo |
| `POST /agentes/pausar-todos` | `agentes.update` | `{ pausados }` |
| `PUT /agentes/departamentos/:clave/parametros` | `agentes.update` | nodo |
| `POST /agentes/tareas/:id/reintentar` | `agentes.update` | `{ ok: true }` |

- [ ] **Paso 1: pruebas que fallan**
  - con tenant, mapa, detalle y por autorizar filtran por sus sucursales, y `revisar` o `reintentar` fuera de alcance da `NotFoundException`;
  - con tenant, `estado`, `pausar-todos` y `parametros` dan `ForbiddenException`;
  - no se puede encender `VENTAS` ni `DIRECCION` (`BadRequestException`);
  - `parametros` sólo acepta las claves de ese departamento, con números `>= 0`; `maximoProductos` entre 1 y 50;
  - `por-autorizar` sólo trae órdenes creadas por `agente-compras` en `PENDIENTE_APROBACION`, con su dictamen;
  - `disponible` es `false` en modo `TIENDA`.
- [ ] **Paso 2:** fallan con `npx jest src/agentes/agentes.service`.
- [ ] **Paso 3: implementar** con `JwtAuthGuard`, `PermissionsGuard`, y `@Audit('AGENTES', …)` en los cambios.
- [ ] **Paso 4:** `npm test` (incluye la consistencia de permisos) y `npm run build`; commit `Fase 7 (tarea 6): API de los agentes`.

### Tarea 7: Pantalla del mapa

**Archivos:** crear `AgentesPage.tsx`, `MapaAgentes.tsx`, `PanelDepartamento.tsx`, `MapaAgentes.test.tsx` en `frontend/src/pages/agentes/`; modificar `App.tsx` (ruta `/agentes`), `Sidebar.tsx` (sección "Reportería (Dirección)", "Agentes", icono `Bot`, permiso `agentes.read`) y `services/api.ts` (`agentesApi`).

**Interfaces, produce:** `MapaAgentes({ nodos, conexiones, porAutorizar, seleccionado, onSeleccionar })`.

```
 Agentes            IA: Ollama   [Almacén ▾] [Revisar ahora] [Pausar todos]
 ┌──────────────────────────────────────┐ ┌─ Finanzas ───────── ● Activo ┐
 │        [ Dirección · 2 ]             │ │ Pendientes: 1                │
 │               ▲                      │ │ 06:01 Dictaminó OC-…: con    │
 │ [Ventas]  [Almacén]→[Compras]→[Fin.] │ │ reserva. "Quedarían $…" (IA) │
 └──────────────────────────────────────┘ └──────────────────────────────┘
 Por autorizar
 OC-202612-000007 · Proveedor · $12,400   CON RESERVA   [Autorizar] [Rechazar]
```

- [ ] **Paso 1: pruebas que fallan**
  - dibuja un botón por nodo y una línea por conexión activa;
  - `VENTAS` dice "Sin agente todavía" y `ALMACEN` inactivo dice "En pausa";
  - Dirección muestra el número por autorizar;
  - clic o Enter en un nodo llama `onSeleccionar('ALMACEN')`.
- [ ] **Paso 2:** `npx vitest run`; fallan.
- [ ] **Paso 3: implementar.** SVG propio para las líneas y botones HTML para los nodos. Consultas con `refetchInterval: 5000`.
  - Autorizar usa `purchasesApi.approveOrder`, con una confirmación que muestra proveedor, total y dictamen. Rechazar usa `purchasesApi.cancelOrder` y exige motivo.
  - Los botones se ocultan sin `purchases.approve`, `purchases.cancel` o `agentes.update`. Exportar `hasPermiso` de `Sidebar.tsx`.
  - Cada orden se abre para ver renglones, la explicación y los productos sin proveedor o sin costo, con enlace al producto.
  - Si `disponible` es `false`, sólo se ve "Los agentes trabajan en el servidor principal".
  - En pantalla chica los nodos van en columna. Funciona en modo oscuro.
- [ ] **Paso 4:** `npx vitest run`, `npx tsc --noEmit`, `npm run build`; commit `Fase 7 (tarea 7): mapa de los agentes`.

### Tarea 8: Punta a punta y documentación

**Archivos:** crear `docs/vault/Decisiones/ADR-017-fase-7-agentes.md`; modificar `docs/vault/Index.md`, `Modulos.md`, `Roadmap.md`, `backend/.env.example` si existe, y la nota de la bóveda.

- [ ] **Paso 1:** copiar `erp_abarrotes` a `erp_agentes_e2e` con `pg_dump` y `psql`; ahí correr `prisma db push` y `ts-node prisma/seed-agentes.ts`. Backend en 3100 con `AGENTES_IA=no`.
- [ ] **Paso 2: comprobar por la API**
  - recién sembrado, "revisar" deja la tarea en espera hasta encender Almacén;
  - con un producto en cero, uno bajo reorden, uno sin proveedor y uno con IVA 0, el flujo termina en `ESPERANDO_AUTORIZACION` y los totales cuadran;
  - "revisar" otra vez no pide lo mismo;
  - autorizar deja la orden `APROBADA` con el usuario humano; rechazar la cancela y al día siguiente no se repite;
  - la existencia, los bancos y las cuentas por pagar no cambiaron;
  - un usuario sin `purchases.approve` recibe 403 al autorizar.
- [ ] **Paso 3:** repetir el flujo con `AGENTES_IA=ollama` y `gpt-oss:20b`; la bitácora dice `IA`. Con Ollama inaccesible, dice `REGLAS` y el flujo termina.
- [ ] **Paso 4:** revisar la pantalla en el navegador, en claro, oscuro y a 390 px.
- [ ] **Paso 5:** escribir el ADR-017 con las decisiones, los pasos para actualizar (`db push`, `seed-agentes.ts`, variables `AGENTES_IA`, `AGENTES_MODELO` y `OLLAMA_URL`) y el límite del IVA en la recepción. Borrar la base `erp_agentes_e2e`.
- [ ] **Paso 6:** commit `Fase 7 (tarea 8): ADR-017 y documentación de los agentes`. Preguntar al usuario antes de aplicar el esquema en `erp_abarrotes`.
