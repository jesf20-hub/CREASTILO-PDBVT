# ADR-009 — Docker verificado de verdad: 2 bugs reales que el análisis estático no atrapó

Ver también: [[../Index]] · [[../Roadmap]] · [[Decisiones/ADR-008-todos-los-pendientes-accionables]]

**Fecha**: 2026-09-11
**Estado**: Resuelto y verificado end-to-end

## Contexto

En la ronda "todos" (ADR-008) el `Dockerfile` se reescribió de una sola etapa a multi-stage, pero **no se pudo probar** — Docker no estaba instalado en ese entorno. Quedó documentado honestamente como "revisado contra el patrón estándar, sin ejecución end-to-end".

En esta sesión el usuario instaló Docker Desktop. Se corrió `docker build`, `docker compose up` (dev) y `docker compose -f docker-compose.prod.yml up` (el mismo comando que usa `ci.yml` en el job `docker-compose-test`) contra el proyecto real. Aparecieron **2 bugs genuinos** que la revisión de código sola no podía atrapar — ninguno era visible sin correr los contenedores de verdad.

## Bug 1 — OpenSSL: Prisma generaba el engine equivocado

`node:20-alpine` es Alpine 3.23, que trae OpenSSL 3.x (`libssl.so.3`) — **no** 1.1. Al arrancar, Prisma no podía detectar la versión de OpenSSL del contenedor y caía a su default (`openssl-1.1.x`), que no existe ahí:

```
PrismaClientInitializationError: Unable to require(`libquery_engine-linux-musl.so.node`)
Details: Error loading shared library libssl.so.1.1: No such file or directory
```

**Fix**: `binaryTargets = ["native", "linux-musl-openssl-3.0.x"]` explícito en `backend/prisma/schema.prisma` (antes solo tenía `provider = "prisma-client-js"`, sin `binaryTargets`, dejando la detección automática — que fallaba). Más `RUN apk add --no-cache openssl` en ambas etapas del Dockerfile por si acaso.

## Bug 2 — El backend se caía por completo contra una BD nueva

Con el volumen de Postgres vacío (primer `docker compose up`, o CI, que siempre parte de cero), el proceso de Node moría al arrancar:

```
PrismaClientKnownRequestError: The table `public.workflows` does not exist
    at WorkflowService.seedCompraWorkflow (WorkflowModule.onModuleInit)
Node.js v20.20.2   ← el proceso termina aquí, código de salida 1
```

Nada en el Dockerfile ni en `docker-compose.yml`/`docker-compose.prod.yml` aplicaba el schema antes de arrancar la app — el proyecto usa `prisma db push` (no hay carpeta `prisma/migrations`, ver [[Decisiones/ADR-004-endpoints-sin-guardia-y-huecos-medios]] y el resto del histórico), y ese paso simplemente no existía en ningún lado del flujo Docker.

**Esto significa que el job `docker-compose-test` de CI, agregado/corregido en ADR-008, nunca había pasado realmente** — solo se había validado la sintaxis YAML, nunca se ejecutó contra Docker real. Un hallazgo honesto que corrige una afirmación de la sesión anterior.

**Fix**: `backend/docker-entrypoint.sh` nuevo — corre `npx prisma db push --skip-generate --accept-data-loss` y luego `exec node dist/src/main.js`. Soporta `SEED_ON_START=true` opcional para además correr el seed (apagado por defecto; en un `docker compose up` normal el primer arranque queda sin datos de ejemplo, igual que en desarrollo local sin Docker — hay que correr `docker compose exec backend npx prisma db seed` a mano si se quieren).

Para que el entrypoint funcione, `prisma`, `ts-node` y `typescript` se movieron de `devDependencies` a `dependencies` en `backend/package.json` — la etapa final del Dockerfile hace `npm ci --only=production`, que antes los excluía.

## Bug 3 (bonus) — `docker-compose.prod.yml` servía un 500 en `/`

Al replicar el smoke test exacto de CI (`curl -f http://localhost:3000/` después del health check), el backend respondía 500:

```
ENOENT: no such file or directory, stat '/frontend/dist/index.html'
```

`main.ts` calculaba la ruta del frontend como `join(__dirname, '..', '..', '..', 'frontend', 'dist')` — correcto en desarrollo local (`backend/dist/src/main.js` → tres `..` llegan a la raíz del monorepo → `frontend/dist`), pero en el contenedor `WORKDIR` es `/app` sin una carpeta `backend/` de por medio: las tres `..` desde `/app/dist/src` se salen de `/app` y terminan en `/frontend/dist`, mientras que `docker-compose.prod.yml` monta el volumen en `/app/frontend/dist`.

**Fix**: nueva variable de entorno opcional `FRONTEND_DIST_PATH` en `main.ts`, con el cálculo relativo de siempre como fallback (no rompe desarrollo local). `docker-compose.prod.yml` la fija en `/app/frontend/dist`, que es donde realmente monta el volumen.

## Verificación

- `docker build` (backend y frontend) — ✅ ambas imágenes
- `docker compose up` (dev: db + backend + frontend, BD nueva desde cero) — ✅ `/api/v1/health` y `http://localhost:5173` responden, backend arranca sin caerse, aplica el schema solo
- `docker compose -f docker-compose.prod.yml up` (BD nueva desde cero) — ✅ replica exacto el smoke test de `ci.yml`: `curl -f /api/v1/health` y `curl -f /` ambos 200
- `npm run build` + `npm test` en `backend/` tras mover dependencias — ✅ 131/131 tests, sin regresiones

## Consecuencias

- El roadmap ítem "Docker sin poder probarse" pasa de bloqueado a resuelto — ver [[../Roadmap]]
- La lección general: una revisión de Dockerfile "contra el patrón estándar" sin ejecución real puede parecer completa y aun así esconder bugs de plataforma (OpenSSL) y de orquestación (falta de migración) que solo aparecen corriendo los contenedores de verdad. Documentado para no repetir la confianza excesiva la próxima vez que algo similar quede "revisado pero no probado".
