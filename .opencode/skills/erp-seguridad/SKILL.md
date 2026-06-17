---
name: erp-seguridad
description: Mejora la seguridad del ERP: autenticación, autorización, validación, auditoría, protección de datos
license: MIT
metadata:
  module: seguridad
---

# ERP Seguridad — Guía de Buenas Prácticas

## Autenticación (Auth)
- **JWT**: Usar access tokens de corta duración (15 min) + refresh tokens (7 días). Rotar refresh token en cada uso (token rotation).
- **Password**: Mínimo 8 caracteres, mayúscula, minúscula, número. Hash con bcrypt (cost factor 12). No almacenar en texto plano.
- **Bloqueo**: Después de 5 intentos fallidos, bloquear cuenta por 30 minutos. Enviar alerta por auditoría.
- **Cambio de password**: Forzar cambio en primer inicio (`debeCambiarPassword=true`). No permitir reutilizar últimos 5 passwords.
- **Sesión**: Al cerrar sesión, revocar refresh token en BD. No confiar solo en frontend logout.

## Autorización (Permisos)
- **PermissionsGuard**: Cada endpoint debe tener su permiso específico. Usar el decorador `@Permissions('recurso.accion')`.
- **Roles**: Los permisos se asignan a roles, no a usuarios individuales. Un usuario puede tener múltiples roles.
- **Validación en backend**: Nunca confiar solo en el frontend para ocultar botones. Validar permisos en cada request.
- **Rutas protegidas**: El frontend debe verificar `user.permisos` antes de mostrar rutas en Sidebar.

## Validación de Datos
- **DTOs**: Usar `class-validator` con decoradores en todos los DTOs de entrada (`@IsString()`, `@IsNumber()`, `@IsOptional()`, `@Min()`, `@Max()`).
- **Sanitización**: Escapar caracteres especiales en entradas de texto (XSS prevention). Usar `escapeXml()` para CFDI.
- **SQL Injection**: Nunca concatenar strings en consultas. Usar Prisma parametrizado siempre.
- **Tipos numéricos**: Validar montos > 0 con `@Min(0.01)`. Usar `Decimal` de Prisma para valores monetarios.

## Auditoría (Audit)
- **Registro automático**: Todos los CREATE, UPDATE, DELETE deben registrar en `Auditorium`. Incluir: userId, accion, recursoTipo, recursoId, detalles, ip, userAgent.
- **Eventos críticos**: LOGIN_SUCCESS, LOGIN_FAILED, PASSWORD_CHANGE, PERMISSION_DENIED deben tener nivel WARNING o CRITICAL.
- **Consultas**: El módulo de auditoría debe permitir filtrar por usuario, acción, recurso, rango de fechas.
- **Retención**: Los logs de auditoría deben conservarse mínimo 90 días. Considerar rotación a tabla histórica.

## Protección de Datos
- **Cifrado**: Datos sensibles (RFC, email, teléfono) deben almacenarse con cifrado simétrico en BD.
- **HTTPS**: En producción, usar HTTPS siempre. Configurar HSTS, CSP, X-Frame-Options en headers.
- **CORS**: En backend, configurar CORS solo para el origen del frontend. No usar `origin: '*'` en producción.
- **Rate Limiting**: Implementar rate limiting en endpoints críticos: login (5/min), create (30/min), API general (100/min).
- **Environment**: Secrets (DB URL, JWT secret) solo en variables de entorno. No hardcodear. `.env` no debe commitearte.

## Buenas Prácticas Adicionales
- **Logs**: No loguear passwords, tokens, o datos sensibles. Usar `Logger` de NestJS con niveles (debug, log, warn, error).
- **Transacciones**: Operaciones que modifican múltiples tablas (venta + inventario + CxC) deben usar `$transaction` de Prisma.
- **Idempotencia**: Endpoints POST críticos (crear venta, registrar pago) deben ser idempotentes usando `idempotencyKey`.
