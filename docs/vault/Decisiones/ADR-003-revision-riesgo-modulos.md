# ADR-003 — Revisión de riesgo por módulo: auditoría, 2FA, backup, comisiones

Ver también: [[../Index]] · [[../Roadmap]] · [[../Testing]] · [[../Modulos]]

**Fecha**: 2026-08-07
**Estado**: Implementado (los 4 hallazgos de mayor riesgo; el resto queda en [[../Roadmap]])

## Contexto

Tras dejar las integraciones (CFDI/AI/WhatsApp/OCR/Email) reales y montar el vault + testing (sesiones previas del mismo día), el usuario pidió una revisión módulo por módulo de los 44 módulos del backend para decidir qué desarrollar a continuación. Se revisó cada servicio buscando específicamente **funcionalidad que aparenta existir pero no hace lo que promete** — no solo código incompleto obvio.

Se encontraron 4 hallazgos que calificaban como riesgo real (no solo pulido):

1. La bitácora de auditoría (`AuditModule`) solo tenía `GET` — nada la alimentaba
2. El 2FA generaba secretos incompatibles con apps estándar y el login nunca lo exigía
3. El backup no tenía restore ni automatización
4. El cálculo de comisiones tenía un bug de JS clásico (`.some(async ...)`) que anulaba el filtro por categoría

El usuario, preguntado por prioridad, eligió "riesgo primero".

## Decisión

Corregir los 4 hallazgos en el orden de menor a mayor superficie de cambio, cada uno con su test de regresión, antes de tocar los huecos funcionales de prioridad media (workflow limitado a un caso, exportación de reportes financieros incompleta, etc. — quedan en [[../Roadmap]]).

### Auditoría: activar la plomería existente, no reconstruirla

El `AuditInterceptor` y el decorador `@Audit()` ya estaban bien diseñados y registrados globalmente — el problema no era de arquitectura sino de que **nadie los usaba**. Se optó por anotar los endpoints uno por uno (`@Audit('RECURSO', 'ACCION')`) en vez de auditar automáticamente todo mutation endpoint, para poder elegir el nombre de recurso/acción en español que tiene sentido de negocio y evitar ruido de auditoría en operaciones triviales (crear una categoría de producto no necesita el mismo nivel de rastro que cancelar una venta).

Se aprovechó para corregir dos problemas del interceptor mismo:
- Guardaba `datosAnteriores` como copia idéntica de `datosNuevos` — no era un diff, era ruido. Se eliminó ese campo del guardado hasta que exista una forma real de capturar el estado previo (leerlo en el servicio antes de mutar, no en el interceptor).
- No redactaba campos sensibles — un `PUT /users/:id` con cambio de contraseña habría guardado la contraseña en texto plano en la bitácora. Se agregó una función `redact()` que sustituye por `[REDACTED]` cualquier clave que contenga `password`, `token`, `secret`, `apiKey`, `csd`, etc.

### 2FA: dos bugs distintos, no uno

El hallazgo inicial fue "el TOTP está mal implementado" (hex en vez de base32). Al rastrear cómo se usaba, apareció un segundo bug independiente: **el login nunca llamaba a la verificación de 2FA** — `verify2FA` solo existía como endpoint suelto que el frontend podía usar o no. Activar 2FA en la pantalla de Seguridad no protegía el login de nadie.

Se corrigieron ambos:
- Algoritmo: `otplib` (v12, no v13 — ver nota de versión abajo) reemplaza el HMAC-SHA1 casero.
- Enforcement: `LoginDto` gana un campo opcional `totpToken`; `AuthService.login()` lo exige si `usuario.twoFactorEnabled`, respondiendo `2FA_REQUIRED` (no un mensaje genérico) para que el frontend sepa mostrar el segundo paso. `LoginPage.tsx` gana ese segundo paso.
- Efecto secundario deseable: `enable2FA` ya no activa 2FA inmediatamente — deja el secreto en estado pendiente hasta que `verify2FA` reciba un código válido por primera vez. Antes, un QR mal escaneado podía dejar a alguien con 2FA "activado" sin poder generar códigos válidos nunca.

**Nota de versión — por qué otplib v12 y no v13**: v13 reescribió la API completa (de `authenticator.generateSecret()/keyuri()/check()` a un set de funciones `generateSecret`/`generateURI`/`verify` bajo un paquete distinto). v12 sigue siendo la versión estable y ampliamente documentada para el patrón `authenticator.*` — la advertencia de "deprecated" que da `npm install` es sobre sub-paquetes internos (`@otplib/preset-default`), no sobre la seguridad de v12 en sí. Se prefirió no migrar a una API nueva sin documentación a mano en la misma sesión que se escribe el código que depende de ella.

### Backup: restore + automatización opcional, nunca por defecto

Se agregó `restoreBackup()` (usa `pg_restore --clean --if-exists`) y `deleteBackup()`, ambos con validación de que el nombre de archivo no incluya separadores de ruta (protección contra path traversal al restaurar por nombre). El backup automático (`@Cron('0 3 * * *')` vía `@nestjs/schedule`) se dejó **apagado por defecto** (`BACKUP_AUTO=false`) — la lógica es la misma que en [[ADR-001-integraciones-reales|ADR-001]]: no romper el comportamiento de quien no configuró nada, y no asumir que `pg_dump`/`pg_restore` están en el PATH de todo despliegue.

### Comisiones: bug de JS puro, no de diseño

`Array.prototype.some()` con un callback `async` siempre devuelve `true` en cuanto hay al menos un elemento, porque el callback retorna una `Promise` (objeto, truthy) sin que `.some()` la espere. El filtro por categoría (`aplicaCategoriaId`) nunca excluía nada — toda venta "pasaba" el filtro sin importar si realmente contenía un producto de esa categoría. Se corrigió con una consulta batch de productos antes del filtro síncrono. Es el tipo de bug que un test unitario atrapa inmediatamente pero una prueba manual (probar con datos donde "coincide" es el caso común) nunca expone — de ahí el test de regresión en `commissions.service.spec.ts` que prueba explícitamente el caso "no coincide".

## Consecuencias

- 32 tests de backend (antes 21), todos con Prisma mockeado — ver [[../Testing]]
- `backend/prisma/seed.ts` gana el permiso `backup.restore` (los demás permisos de backup ya existían vía el loop genérico recurso×acción)
- Pendiente real: el resto de hallazgos de esta revisión (workflow limitado a un solo caso de uso, exportación de reportes financieros incompleta, `tenant` sin aislamiento verificado en queries, etc.) — quedan documentados en [[../Roadmap]] para la siguiente iteración del loop
