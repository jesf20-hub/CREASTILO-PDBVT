---
name: erp-administracion
description: Mejora la administración del sistema: configuración, monitoreo, backup, rendimiento, mantenimiento
license: MIT
metadata:
  module: administracion
---

# ERP Administración — Guía de Operación del Sistema

## Configuración General
- **Empresa**: Mantener actualizados nombre, RFC, dirección, teléfono, email en `/configuracion`. Estos datos se usan en CFDI y reportes.
- **Impuestos**: El IVA% general se configura en Configuración General. Por producto se puede sobrescribir con `iva` e `ieps`.
- **Moneda**: Por ahora solo MXN. Si se agregan más monedas, implementar tipo de cambio y conversión.

## Backup
- **Creación manual**: Botón en `/backup` ejecuta `pg_dump`. El archivo `.dump` se guarda en `backend/backups/`.
- **Prerrequisito**: `pg_dump` debe estar instalado en el servidor y accesible desde el PATH.
- **Restauración**: Para restaurar, usar `pg_restore -U postgres -d erp_abarrotes backup-file.dump` desde terminal.
- **Automatización**: En producción, programar backup diario con cron/task scheduler.
- **Retención**: Mantener últimos 30 días de backups. Limpiar archivos más antiguos automáticamente.

## Monitoreo y Rendimiento
- **Logs**: NestJS escribe logs en consola. En producción, redirigir a archivo con rotación. Los errores de Prisma se loguean automáticamente.
- **Auditoría**: Revisar periodicamente `/audit` para detectar actividad sospechosa. Filtrar por nivel CRITICAL o ERROR.
- **Slow queries**: Prisma puede loguear queries lentas (configurar `log: ['query', 'info', 'warn', 'error']` en PrismaService).
- **Caching**: Para consultas pesadas (dashboard, reportes), considerar usar React Query `staleTime` y `gcTime` en frontend y Redis en backend para producción.
- **Índices BD**: Verificar que las columnas usadas en WHERE y ORDER BY tengan índices. Prisma puede generar migraciones con índices.

## Mantenimiento de BD
- **Esquema**: Para modificar la BD siempre editar `schema.prisma` primero, luego `npx prisma generate` (cliente) y `npx prisma db push` (BD).
- **Migraciones**: En producción usar `prisma migrate deploy` con archivos de migración generados con `prisma migrate dev`.
- **Seed**: Los datos de prueba están en `database/seed_test_data.sql`. Para recargar: `psql -U postgres -d erp_abarrotes -f database/seed_test_data.sql`.
- **Vacuum**: PostgreSQL requiere VACUUM periódico para mantener rendimiento. Configurar autovacuum.

## Gestión de Usuarios
- **Creación**: Admin crea usuarios en `/users`. Asignar roles con permisos específicos.
- **Roles**: Los roles se administran en `/roles`. No eliminar roles que están en uso. Preferir desactivar (cambiar estatus).
- **Permisos**: Los permisos del sistema se definen en la tabla `permisos`. No eliminar permisos, solo agregar nuevos si la funcionalidad lo requiere.
- **Contraseñas**: El admin puede resetear passwords. El sistema fuerza cambio de password en primer inicio.

## Resolución de Problemas Comunes

| Problema | Causa posible | Solución |
|----------|--------------|----------|
| Backend no inicia | Puerto 3000 ocupado | Cambiar puerto o matar proceso |
| "serial type" en db push | Schema out of sync | Verificar que el schema.prisma coincida exactamente con la BD actual |
| Frontend no conecta | Proxy mal configurado | Verificar `vite.config.ts` proxy a `http://localhost:3000` |
| Login no funciona | Token expirado o BD caída | Verificar que PostgreSQL esté corriendo y JWT_SECRET sea correcto |
| CFDI no timbra | Configuración incompleta | Llenar todos los campos en configuración CFDI antes de timbrar |
| Backup falla | pg_dump no instalado | Instalar PostgreSQL tools o configurar ruta de pg_dump |

## Comandos Útiles

```bash
# Iniciar desarrollo
cd backend && npm run start:dev   # Terminal 1
cd frontend && npm run dev        # Terminal 2
# o usar: start_servers.cmd

# Compilar
cd backend && npx nest build
cd frontend && npm run build

# Prisma
cd backend
npx prisma generate   # Regenerar cliente después de cambios en schema
npx prisma db push    # Sincronizar schema con BD (desarrollo)
npx prisma studio     # UI web para explorar BD

# Logs
# Backend: consola de nest start:dev
# Frontend: consola de vite

# Backup/restore
pg_dump -U postgres -d erp_abarrotes > backup.sql
psql -U postgres -d erp_abarrotes < backup.sql
```
