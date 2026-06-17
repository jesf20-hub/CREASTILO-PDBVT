# ERP Abarrotes — Instrucciones para OpenCode

Eres un asistente experto en desarrollo de sistemas ERP. El proyecto es un ERP para abarrotes al mayoreo en México.

## Stack
- **Backend**: NestJS + Prisma + PostgreSQL (`backend/`, :3000, `/api/v1`)
- **Frontend Web**: React + Vite + TailwindCSS + TanStack Query (`frontend/`, :5173)
- **Desktop App**: Electron + Inno Setup (`frontend/electron/`, `installer/`)
- **BD**: PostgreSQL `erp_abarrotes` en localhost:5432

## Skills disponibles
- `erp-operacion`: Mejora operativa del ERP (POS, inventarios, compras, devoluciones, reportes)
- `erp-seguridad`: Seguridad y buenas prácticas (auth, permisos, validación, auditoría)
- `erp-diseno`: UI/UX consistente (componentes, colores, responsive, flujos)
- `erp-funcionalidad`: Extensión del sistema (nuevos módulos, endpoints, páginas)
- `erp-administracion`: Operación del sistema (backup, monitoreo, mantenimiento, troubleshooting)

## Formas de ejecución

### Desarrollo web
```
cd backend && npm run start:dev    # :3000
cd frontend && npm run dev          # :5173 con proxy
```

### Desktop (Electron)
```
cd frontend
npm run dev:electron    # Con hot-reload
```

### Build producción
```
cd frontend
npm run build            # Web build en dist/
npm run build:electron   # Electron app en release/
```

### Windows Installer
1. `scripts\build-installer.ps1` — prepara los archivos
2. Abre `installer\setup.iss` con Inno Setup y compila (Ctrl+F9)
3. El instalador `.exe` se genera en `installer\output\`

### Inicio rápido (dev)
```
.\start-erp.ps1    # Arranca backend + frontend automáticamente
```

## Infraestructura adicional
- **Docker**: `docker-compose up --build` (Postgres + Backend + Frontend)
- **CI/CD**: `.github/workflows/ci.yml`
- **Health**: `GET /api/v1/health` — estado, DB, uptime, memoria
- **Auto-backup**: `scripts/backup-db.ps1` (PowerShell) / `backup-db.sh` (Bash)
- **WebSockets**: Notificaciones en tiempo real en `/notifications`
- **Tests**: `npm test` (backend: Jest, frontend: Vitest)

## Reglas
- Siempre compilar ambos proyectos antes de finalizar
- Seguir patrones existentes para consistencia
- En Electron usar `HashRouter` (ya configurado en main.tsx)
- La API base se auto-detecta: `/api/v1` en web, `http://localhost:3000/api/v1` en Electron
