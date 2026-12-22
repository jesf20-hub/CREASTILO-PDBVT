# ADR-010 — Empaquetado de Electron resuelto (Modo Desarrollador + secretos bundleados)

Ver también: [[../Index]] · [[../Roadmap]] · [[Decisiones/ADR-008-todos-los-pendientes-accionables]] · [[Decisiones/ADR-009-docker-verificado]]

**Fecha**: 2026-09-11
**Estado**: Resuelto — con una decisión de producto explícita, no solo un fix técnico

## Contexto

Desde ADR-008 el empaquetado de Electron estaba bloqueado: `electron-builder` avanzaba hasta que necesitaba extraer `winCodeSign` (herramientas de firma de macOS que se descargan incluso para builds de Windows) y fallaba con:

```
ERROR: Cannot create symbolic link : El cliente no dispone de un privilegio requerido.
```

Esto requiere `SeCreateSymbolicLinkPrivilege`, que en Windows normal solo tienen los administradores — a menos que se active el **Modo de Desarrollador** (Configuración → Privacidad y seguridad → Para desarrolladores), que concede ese privilegio a cualquier usuario sin necesitar elevación por sesión.

## Resolución

El usuario activó el Modo de Desarrollador de Windows (confirmado vía registro: `HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock\AllowDevelopmentWithoutDevLicense = 1`). Con eso:

- `npm run build:electron:dir` completó de punta a punta: extrajo `winCodeSign`, empaquetó, y generó `frontend/release/win-unpacked/ERP Abarrotes.exe` con todos sus recursos.
- La firma de código se omite (`no signing info identified, signing is skipped`) — eso es esperado, no hay certificado de firma configurado, y no es parte de este bloqueo.

## Hallazgo adicional: el `.exe` empaquetado no podía arrancar de todas formas

Con el bloqueo de permisos resuelto, se encontró un segundo problema, independiente: `build.extraResources` en `frontend/package.json` copia el backend hacia `resources/backend/` con un `filter` que **excluía `.env` a propósito** (solo incluía `dist/`, `prisma/`, `package.json`, `node_modules/`). El proceso backend que `electron/main.js` lanza internamente (`spawn('node', [mainFile], ...)`) hereda el entorno del proceso Electron, que no trae `DATABASE_URL`/`JWT_SECRET` — así que el backend embebido habría fallado su `validateEnv()` al arrancar en cualquier máquina donde se instalara.

Esto es una decisión de producto, no un bug con una única respuesta correcta: bundlear `.env` en el instalador es razonable si la app la vas a correr tú mismo (mismo `.env`, misma BD local), pero es un riesgo real si el instalador se fuera a distribuir a otras personas/máquinas con sus propias credenciales — cada copia del instalador llevaría el `DATABASE_URL`/`JWT_SECRET` de quien lo generó. Se preguntó explícitamente antes de decidir.

**Decisión del usuario**: bundlear `.env` — esta instalación es para uso propio, no para distribuir a terceros. Se agregó `.env` al `filter` de `extraResources`. Si el plan cambia algún día (distribuir el instalador a otras computadoras/clientes), esto debe reemplazarse por una pantalla de configuración de primer arranque que pida las credenciales en vez de traerlas de fábrica — **no reusar este approach en ese escenario**.

## Lo que no se pudo verificar

No fue posible confirmar, desde la terminal automatizada de esta sesión, que la ventana de la aplicación realmente se abre y renderiza: al lanzar `ERP Abarrotes.exe` desde este shell, el proceso no deja rastro (sin puerto 3000 escuchando, sin proceso persistente en `tasklist`), lo cual es consistente con que una GUI nativa de Windows no siempre logra inicializarse igual desde un contexto no interactivo/sin sesión de escritorio real — no es necesariamente una señal de que la app esté rota. Queda pendiente que el usuario abra el `.exe` con doble clic desde su propio escritorio para la confirmación visual final.

## Verificación

- `npm run build:electron:dir` — ✅ completa sin errores de symlink, genera `ERP Abarrotes.exe` + recursos
- `resources/backend/.env` presente en el paquete tras el fix — ✅ confirmado (mismas claves que `backend/.env`, valores no impresos)
- Apertura visual de la ventana — ⚠️ no verificado desde este entorno, pendiente de confirmación manual del usuario

## Consecuencias

- El roadmap pasa este ítem de bloqueado a resuelto — ver [[../Roadmap]]
- Documentado explícitamente el límite: bundlear secretos en el instalador es válido *solo* mientras esta app no se distribuya a otras máquinas/personas
