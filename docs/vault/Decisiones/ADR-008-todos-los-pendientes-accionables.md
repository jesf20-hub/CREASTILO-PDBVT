# ADR-008 — "Todos los pendientes accionables" en una sola ronda

Ver también: [[../Index]] · [[../Roadmap]] · [[../Testing]] · [[Decisiones/ADR-004-endpoints-sin-guardia-y-huecos-medios]] · [[Decisiones/ADR-006-aislamiento-multi-tenant]] · [[Decisiones/ADR-007-cxp-y-ecommerce-aislados]]

**Fecha**: 2026-08-11
**Estado**: Implementado — lo que era ejecutable sin credenciales/infra externa

## Contexto

El roadmap acumulado tenía ~12 pendientes. El usuario pidió "todos". Antes de tocar código se separaron en dos grupos:

- **Bloqueados por algo que no es código** (5): CFDI/Facturapi, `ANTHROPIC_API_KEY`, `TWILIO_*`/`SMTP_*` reales, un servicio de Windows (PM2/NSSM), certificados HTTPS. Ninguno se intentó — no hay forma de obtenerlos desde este entorno.
- **Ejecutables** (~10): todo lo demás. Esta ronda los cubre.

## Hallazgo que cambió el orden de prioridad: CI nunca corría los tests

Al ir a "agregar Playwright E2E y Vitest al CI" se encontró que **el job `build-backend` de `ci.yml` nunca tenía un paso `npm test`** — compilaba, hacía `db push`, sembraba y construía la imagen Docker, pero los 107 tests de Jest (incluidos todos los de regresión de ADR-003 a ADR-007) nunca se ejecutaban en CI. La documentación de sesiones anteriores decía "CI solo corre Jest del backend" — **eso también era falso**, CI no corría nada de Jest. Corregido: se agregó el paso de test a `build-backend`, un paso de test a `build-frontend`, y un job `e2e` nuevo (Postgres de servicio + backend levantado + Playwright contra Chromium).

## Corrección de documentación: rate limiting ya existía

El roadmap decía "rate limiting pendiente en /auth". Al revisar para implementarlo, resultó que **ya estaba completo**: `RateLimitGuard` + `@RateLimit()` en login/refresh/forgot-password/reset-password, con bloqueo global por IP tras 100 intentos/15 min. Cero tests, sin embargo — se agregó `rate-limit.guard.spec.ts` (5 tests). La limitación real que sí queda: el store es un `Map` en memoria, no sobrevive un reinicio ni se comparte entre réplicas — anotado para cuando el proyecto corra con más de una instancia.

## Logging estructurado

`nest-winston` + `winston-daily-rotate-file`: consola (dev) + `logs/app-*.log` (todos los niveles, JSON, 14 días) + `logs/error-*.log` (solo errores, 30 días). Nivel configurable con `LOG_LEVEL`. Reemplaza el logger default de Nest en `main.ts` sin tocar las ~200 llamadas a `Logger` ya existentes en el código (siguen funcionando igual, ahora con persistencia).

## Automatización del chequeo de permisos huérfanos

El script ad-hoc que encontró los 3 endpoints inalcanzables en ADR-004 (comparar `@Permissions()` contra `prisma/seed.ts`) se convirtió en `permissions-consistency.spec.ts` — corre en cada `npm test`, ya no depende de que alguien se acuerde de correrlo a mano.

## EmailPage completo: history, config editable desde BD, test

`EmailPage.tsx` llamaba a 3 endpoints que no existían (ver ADR-004/ADR-005). Se resolvió con dos modelos nuevos:

- **`EmailLog`**: cada envío (exitoso o no, SMTP o DEV_LOG) queda registrado — antes no había ningún rastro persistente de qué correos se habían intentado enviar.
- **`EmailConfiguracion`**: config SMTP editable desde la UI, con prioridad sobre las variables de entorno (`getTransporter()` primero busca una config activa en BD, si no hay cae a `.env`, si tampoco hay cae a DEV_LOG — mismo patrón de capas de ADR-001). Al guardar una config nueva se desactiva la anterior (se conserva el historial) y se invalida el transporter cacheado.

**Bug encontrado al construir esto**: el campo `pass` de `EmailConfiguracion` no coincidía con ningún patrón de `SENSITIVE_KEYS` en `audit.interceptor.ts` — el chequeo era `k.includes('password')`, y `"pass"` no contiene `"password"` como substring (es al revés). Una contraseña SMTP guardada desde la UI se habría escrito en texto plano en la bitácora de auditoría. Corregido agregando `'pass'`/`'pwd'` a la lista, con `redact()` exportado y tests directos (`audit.interceptor.spec.ts`) para que no vuelva a pasar inadvertido.

## Carta Porte: clave de producto/servicio

`Producto.claveProdServ` (8 dígitos, catálogo SAT `c_ClaveProdServ`) — el campo que ADR-005 dejó pendiente. `CartaPorteService.create()` ahora rechaza mercancías ligadas a un producto sin esa clave capturada, con un mensaje que dice exactamente qué producto completar y dónde. Mercancías con solo descripción libre (sin `productoId`) no se validan — no hay nada contra qué verificarlas. Campo agregado también al formulario de `ProductsPage.tsx`.

## Backfill de sucursalId (CxP/ecommerce históricos)

`prisma/backfill-sucursal.ts` (`npm run prisma:backfill-sucursal`, soporta `--dry-run`), idempotente. Para `CuentaPagar`: infiere la sucursal vía `facturaProveedor.ordenCompraId → ordenCompra.sucursalId`; sin OC (facturas OCR) se queda en `null` a propósito, no hay señal confiable. Para `OrdenEcommerce`: usa `venta.sucursalId` si ya se confirmó, si no cae al almacén de la tienda actual. Corrido contra la BD real de esta sesión: encontró y corrigió 1 registro de cada tipo que habían quedado huérfanos de sesiones de prueba anteriores.

## Cobertura de tests ampliada

`products` (create con cálculo de utilidad, incluido el caso `precioCompra=0` para no dividir entre cero), `price.service` (actualización masiva: porcentaje/fijo, aumentar/disminuir/establecer, clamp en 0), `clients` y `providers` (create con validación de duplicados — providers valida código Y RFC por separado, clients solo código — e importación CSV con acumulación de errores por fila). 131 tests de backend en total (antes 107).

## Electron: icono placeholder nunca reemplazado

`electron/icon.ico` era un archivo de texto de 180 bytes ("Placeholder: Replace this file...") — nunca se completó el paso manual que `build-icon.ps1` dejaba documentado. Cualquier intento de `npm run build:electron` fallaba en el paso de empaquetado con `shas unknown format`. Se generó un `.ico` real multi-resolución (16 a 256px) a partir del mismo diseño SVG que el script ya proponía, con `sharp` + `to-ico` (instalados con `--no-save`, no quedaron como dependencias permanentes — es un script de mantenimiento de un solo uso, `electron/generate-icon.cjs`, documentado para volver a correrse si cambia el diseño).

Con el ícono corregido, el empaquetado avanzó (descargó el binario de Electron, 115 MB, sin problema) pero se topó con un bloqueo real distinto: **`electron-builder` intenta descargar `winCodeSign` (herramientas de firma de macOS) incluso en un build de Windows, y extraerlo falla por permisos** (`Cannot create symbolic link: El cliente no dispone de un privilegio requerido` — la cuenta de Windows actual no tiene `SeCreateSymbolicLinkPrivilege`). Esto es un bloqueo de permisos del sistema operativo, no de código ni de red — se resuelve activando el Modo de Desarrollador de Windows (Configuración → Privacidad y seguridad → Para desarrolladores) o ejecutando como Administrador. No se intentó forzar porque requeriría elevar privilegios sin que el usuario lo haya pedido explícitamente.

Efecto secundario encontrado y corregido: el intento de empaquetado dejó una carpeta `release/win-unpacked/` con una copia completa de `backend/node_modules` (incluidos los tests internos de `bcrypt`) — Vitest la recogía por error al no estar excluida, haciendo fallar `npm test` del frontend con errores que no tenían nada que ver con el código del proyecto. Se limpió la carpeta y se excluyó `release/**` en `vitest.config.ts` y `.gitignore`.

## Docker: no se pudo ejecutar, pero se revisó y corrigió el Dockerfile

Docker no está instalado en este entorno — no se pudo correr `docker build`/`docker-compose`. Se revisó el `Dockerfile` de todas formas y se encontró un problema real de robustez: era de una sola etapa, hacía `COPY dist/` sin compilar nada — solo "funcionaba" porque `ci.yml` corre `npm run build` en el host antes del paso de Docker. Un `docker build` aislado en un clon fresco habría fallado en silencio (`dist/` está en `.gitignore`, no existe hasta compilar). Se reescribió como multi-stage (build stage compila desde código fuente, production stage solo copia el `dist/` resultante) — **no se pudo verificar con `docker build` real**, revisado contra el patrón estándar de Node/Nest pero sin ejecución end-to-end.

## Consecuencias

- 131 tests de backend (antes 107), 23 suites (antes 19)
- 3 modelos Prisma nuevos: `EmailConfiguracion`, `EmailLog`, más el campo `Producto.claveProdServ`
- `ci.yml` corre tests de verdad por primera vez — cualquier regresión futura de las ~24 spec suites se atrapa antes de merge
- Dos bugs de seguridad/correctness encontrados de pasada mientras se construía otra cosa: la contraseña SMTP sin redactar en auditoría, y el Dockerfile de una sola etapa
- Sigue habiendo 5 pendientes genuinamente bloqueados (credenciales externas + servicio Windows + HTTPS) y 2 nuevos hallazgos honestos (Electron necesita Modo Desarrollador de Windows para empaquetar; Docker no se pudo probar en absoluto) — todos documentados en [[../Roadmap]], ninguno maquillado como "resuelto"
