# Arquitectura

Ver también: [[Index]] · [[Modulos]] · [[Base-de-Datos]]

## Stack

| Capa | Tecnología | Puerto | Notas |
|---|---|---|---|
| Backend | NestJS + Prisma + PostgreSQL | `:3000` | API base `/api/v1`, Swagger en `/api/docs` |
| Frontend Web | React + Vite + TailwindCSS + TanStack Query | `:5173` (dev) | En producción se sirve desde el propio backend en `:3000` |
| Desktop | Electron + Inno Setup | — | `frontend/electron/`, usa `HashRouter` |
| Base de datos | PostgreSQL 18 (dev local) / 16-alpine (Docker, CI) | `:5432` | Ver [[Base-de-Datos]] |

## Diagrama de alto nivel

```mermaid
flowchart TB
    subgraph Cliente
        WEB["Frontend Web<br/>React + Vite<br/>:5173 dev"]
        ELECTRON["App Desktop<br/>Electron + HashRouter"]
    end

    subgraph Backend["Backend NestJS :3000"]
        API["API REST<br/>/api/v1"]
        AUTH["Auth Module<br/>JWT + Refresh Token"]
        GUARD["PermissionsGuard<br/>RBAC"]
        WS["WebSockets<br/>/notifications"]
    end

    subgraph Datos
        PG[(PostgreSQL<br/>84 modelos)]
    end

    subgraph Externo["Integraciones externas (ver Integraciones)"]
        FACTURAPI["Facturapi (PAC)<br/>CFDI 4.0"]
        TWILIO["Twilio<br/>WhatsApp"]
        SMTP["SMTP<br/>Email"]
        CLAUDE["Anthropic API<br/>Chat IA"]
    end

    WEB -->|axios /api/v1| API
    ELECTRON -->|http://localhost:3000/api/v1| API
    API --> AUTH --> GUARD
    API --> PG
    WEB -.->|socket.io| WS
    API --> FACTURAPI
    API --> TWILIO
    API --> SMTP
    API --> CLAUDE
```

## Puntos clave de diseño

- **Single port en producción**: el backend sirve el build estático del frontend (`frontend/dist/`) vía Express, con fallback SPA — así solo hay que exponer `:3000`.
- **API wrapper**: todas las respuestas del backend vienen envueltas en `{ success, data }`; el interceptor de axios en `frontend/src/services/api.ts` las desenvuelve automáticamente.
- **Auth**: JWT + refresh token, permisos granulares por endpoint vía `@Permissions('modulo.accion')` + `PermissionsGuard`. El admin (`nivel <= 1`) tiene bypass total (ver `frontend/src/components/layout/Sidebar.tsx`).
- **Multi-tenant incipiente**: existen los modelos `Tenant`/`TenantSucursal`, pero no está confirmado que todas las queries filtren por tenant — no tratar como aislamiento real todavía.

## Dónde vive cada cosa

```
backend/
  src/
    app.module.ts        ← registro de los 44 módulos
    prisma/               ← PrismaService, cliente generado
    common/                ← guards, decorators, interceptors compartidos
    <cada-modulo>/         ← controller + service + module + dto por módulo de negocio
  prisma/
    schema.prisma          ← 84 modelos
    seed.ts                ← usuarios, roles, permisos, catálogos
    seed-data.ts            ← productos, clientes, proveedores de ejemplo

frontend/
  src/
    pages/                 ← 63 páginas, una por ruta
    components/layout/      ← Sidebar.tsx (fuente de verdad de la navegación), Layout.tsx
    services/api.ts          ← cliente axios + interceptor
    stores/                  ← Zustand (auth, tema)
```
