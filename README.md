# ERP Abarrotes

ERP para una comercializadora de abarrotes al mayoreo en México: punto de venta, inventario
por lotes, compras, crédito y cobranza, reparto, facturación CFDI 4.0, finanzas y sucursales.

**Versión actual: v3.1** (2026-12-22). Notas completas en el
[release v3.1](https://github.com/jesf20-hub/CREASTILO-PDBVT/releases/tag/v3.1).

## Novedades de v3.1

La v3.1 agrega la **Fase 5, mermas**, para que lo que se pierde se descuente de la utilidad, como
en el CRM:

- Reporte de utilidad real después de merma, en total y por producto.
- Devoluciones con renglón revendible o en merma con motivo, también en la caja.
- Catálogo de 8 motivos de merma; robo o faltante cuenta como evitable.
- Botón **Dar de baja** en Lotes para lotes caducados o dañados.
- Faltantes de traspaso y lo que no regresa de una ruta se registran como merma.
- Reporte "Ajustes y mermas", merma del día y utilidad real en el dashboard, costo estimado
  antes de guardar y **Shift+F8** en la caja para registrar una merma.

Si vienes de v3.0, sigue los pasos de [Actualizar desde v3.0](#actualizar-desde-v30).

## Novedades de v3.0

La v3.0 agrega los módulos que le faltaban frente al CRM de abarrotera, en cuatro fases:

- **Fase 1, caja y ventas:** controles de caja y ventas.
- **Fase 2, reparto:** rutas de reparto, traspasos con recepción, visitas y mermas.
- **Fase 3, finanzas:** bancos, contabilidad electrónica y nómina.
- **Fase 4, avanzado:**
  - Listas de precios por cliente e historial de precios.
  - Paquetes con vigencia.
  - Transformaciones (partir, seleccionar, armar).
  - Filtros guardados en reportes.
  - Equipo de la caja.
  - App del celular sin señal.
  - Sucursal con servidor propio que vende sin internet y se sincroniza.

Si vienes de v2.0, sigue los pasos de [Actualizar desde v2.0](#actualizar-desde-v20).

## Componentes

| Carpeta | Qué es | Tecnología |
| --- | --- | --- |
| `backend/` | API en `/api/v1`, documentación Swagger en `/api/docs` | NestJS 10, Prisma 5, PostgreSQL |
| `frontend/` | Aplicación web y de escritorio | React 18, Vite, TailwindCSS, TanStack Query, Electron |
| `mobile/` | App del celular para chofer y vendedor ([README](mobile/README.md)) | Flutter |
| `installer/`, `scripts/` | Instalador de Windows y scripts de arranque | Inno Setup, PowerShell |
| `docs/vault/` | Arquitectura, módulos y decisiones (ADR) | Markdown |

## Arrancar en desarrollo

Necesitas Node.js y PostgreSQL. La base se llama `erp_abarrotes`.

```bash
# Backend
cd backend
cp .env.example .env      # y llena los valores
npm install
npx prisma db push
npx prisma generate
npm run prisma:seed
npm run start:dev         # puerto 3000 (variable PORT)

# Frontend, en otra terminal
cd frontend
npm install
npm run dev               # http://localhost:5173, manda /api al backend
```

Con Docker: `docker compose up` levanta la base, el backend (3000) y el frontend (5173).

## Actualizar desde v3.0

El esquema de la base cambió. Después de bajar el código, en `backend/`:

```bash
npx prisma db push --accept-data-loss   # aviso por una restricción nueva en una columna vacía; no se pierden datos
npx prisma generate
npm run prisma:seed                     # crea y liga los 8 motivos de merma; se puede repetir
```

No hay permisos nuevos.

## Actualizar desde v2.0

Haz los pasos de [Actualizar desde v3.0](#actualizar-desde-v30), que también agregan los
permisos nuevos de v3.0. Si la base ya tenía datos, corrige además la sucursal de los registros
viejos:

```bash
npx ts-node prisma/backfill-sucursal.ts --dry-run  # revisa qué corregiría
npx ts-node prisma/backfill-sucursal.ts            # una sola vez, si la base ya tenía datos
```

## Sucursal con servidor propio

Por omisión el backend trabaja como servidor principal (`ERP_MODO=NUBE`). Una sucursal con
servidor propio usa `ERP_MODO=TIENDA` y se conecta al principal con un token. El token se
genera en **Configuración → Sincronización**. Las variables `ERP_*` están comentadas en
`backend/.env.example`, y el diseño está en
[ADR-014](docs/vault/Decisiones/ADR-014-fase-4-avanzado.md).

## Pruebas

```bash
cd backend && npm test             # Jest
cd frontend && npm test           # Vitest
```

## Documentación

- [Índice de la documentación](docs/vault/Index.md)
- [Documentación del sistema](DOCUMENTACION_SISTEMA.md)
- Decisiones: de [ADR-011](docs/vault/Decisiones/ADR-011-fase-1-caja-y-ventas.md) a
  [ADR-014](docs/vault/Decisiones/ADR-014-fase-4-avanzado.md) cubren las fases de v3.0, y
  [ADR-015](docs/vault/Decisiones/ADR-015-fase-5-mermas.md) la fase de mermas de v3.1.
