# ERP Abarrotes

ERP para una comercializadora de abarrotes al mayoreo en México: punto de venta, inventario
por lotes, compras, crédito y cobranza, reparto, facturación CFDI 4.0, finanzas y sucursales.

**Versión actual: v3.3** (2026-12-23). Notas completas en el
[release v3.3](https://github.com/jesf20-hub/CREASTILO-PDBVT/releases/tag/v3.3).

## Novedades de v3.3

La v3.3 corrige el IVA de los abarrotes exentos y los lotes al convertir un pedido en venta:

- La caja, las ventas pausadas, las cotizaciones y las órdenes de compra usan la tasa de IVA de
  cada producto (0 % en abarrotes básicos), no el 16 % fijo. La caja ya no pide más dinero del que
  cuesta la venta.
- La recepción de compras usa la tasa de cada renglón de la orden, y con ella salen la factura del
  proveedor y la cuenta por pagar.
- Convertir un pedido en venta saca de los lotes, primero del que caduca antes, y del almacén
  principal de la sucursal. Cancelar o devolver la regresa a sus lotes.

Si vienes de v3.2, sigue los pasos de [Actualizar desde v3.2](#actualizar-desde-v32).

## Novedades de v3.2

La v3.2 agrega la **Fase 6**, que corrige cifras equivocadas y lotes que no cuadraban con la
existencia, y arregla el inicio de sesión:

- Quien usa 2FA ya puede escribir su código en la web, y «Credenciales inválidas» se queda en
  pantalla.
- Las mermas de una sucursal con servidor propio suben al principal y cuentan en su utilidad real.
- Devolver en la caja una venta a crédito baja primero lo que se debe de esa venta.
- **Devoluciones** toma en cuenta el descuento del renglón.
- Las ventas del dashboard se cuentan por el día de la tienda.
- Los ajustes de conteo mueven los lotes, desde el almacén de la tarjeta.
- Se puede recibir una compra con un número de lote repetido, y los lotes vacíos quedan AGOTADO.

Si vienes de v3.1, sigue los pasos de [Actualizar desde v3.1](#actualizar-desde-v31).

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

## Actualizar desde v3.3: agentes por departamento y Resurtido

Almacén, Compras y Finanzas preparan el resurtido y una persona autoriza cada orden en
**Reportería → Agentes**. Nacen en pausa y no piden nada hasta que se encienden. Esto sí cambia al
actualizar, aunque sigan en pausa:

- **Generar OC Automáticas** elige al proveedor preferido más barato y, si no hay preferidos, al más
  barato de todos. Ya no pide paquetes.
- **Recibir una compra** guarda el costo recibido como costo de ese proveedor y, si no estaba ligado al
  producto, lo liga como no preferido. La pantalla de Recepciones enseña el costo y deja corregirlo.

Si hay sucursales con servidor propio, actualiza **primero el principal**. En cada tienda haz los mismos
pasos **sin la semilla** (`seed-agentes.ts`) ni `AGENTES_IA`: los usuarios de los agentes bajan del
principal. Si la corres ahí por error, se niega y no cambia nada.

1. Respalda la base.
2. **Detén el servidor.**
3. Baja el código y, en `backend/`:

   ```bash
   npm ci
   npx prisma generate
   npx prisma db push                  # cinco tablas nuevas agentes_*; no cambia las demás
   npx ts-node prisma/seed-agentes.ts  # sólo en el principal; se puede repetir
   ```

4. En `backend/.env`, define `AGENTES_IA` (`no`, `ollama` o `claude`). Las demás variables están en
   `backend/.env.example`.
5. Compila el backend y el frontend, y arranca el servidor.

Con Docker, `AGENTES_IA`, `AGENTES_MODELO` y `OLLAMA_URL` se toman del entorno, y la semilla se
corre con `docker compose exec backend npx ts-node prisma/seed-agentes.ts`. Dentro del contenedor, el
Ollama del equipo es `http://host.docker.internal:11434`.

Permisos nuevos: `agentes.read` y `agentes.update`; la semilla se los da al rol ADMIN. Antes de
encenderlos:

1. En **Productos → Resurtido**, captura los proveedores de cada producto (puedes marcar varios
   preferidos), su costo, «Pedir cuando baje a» y «Llenar hasta». Con los filtros se ve lo que falta.
   Un producto sin punto de reorden no lo ven los agentes.
2. Lee los límites en [ADR-017](docs/vault/Decisiones/ADR-017-fase-7-agentes.md) y las reglas de
   proveedores en [ADR-018](docs/vault/Decisiones/ADR-018-resurtido.md).

Si vienes de v3.2, sigue también los pasos de abajo.

## Actualizar desde v3.2

El esquema de la base no cambió y no hay permisos nuevos. Después de bajar el código:

```bash
cd backend && npm ci && npm run build && cd ..
cd frontend && npm ci && npm run build
```

Después reinicia. Las recepciones y cotizaciones ya guardadas con el IVA mal no se corrigen solas.

## Actualizar desde v3.1

Con sucursales que tienen servidor propio, actualiza **primero el principal y después las
tiendas**: un principal con la versión anterior rechaza las mermas.

El esquema de la base cambió. Después de bajar el código, en `backend/` de cada servidor:

```bash
npm ci
npx prisma db push                   # columna nueva en mermas; no se pierden datos
npx prisma generate
npx ts-node prisma/lotes-agotados.ts # pasa a AGOTADO los lotes vacíos; se puede repetir
```

El último comando también lista los productos con más cantidad en lotes que en existencia. No los
corrige: hay que contarlos y ajustarlos. Después compila el backend y el frontend, y reinicia.

No hay permisos nuevos. La v3.3 no agrega pasos: con esto ya quedas en la v3.3.

## Actualizar desde v3.0

También aplica el orden de [Actualizar desde v3.1](#actualizar-desde-v31): primero el principal.
Después de bajar el código, en `backend/` de cada servidor:

```bash
npm ci
npx prisma db push --accept-data-loss   # aviso por una restricción nueva en una columna vacía; no se pierden datos
npx prisma generate
npm run prisma:seed                     # crea y liga los 8 motivos de merma; se puede repetir
npx ts-node prisma/lotes-agotados.ts    # pasa a AGOTADO los lotes vacíos; se puede repetir
```

Después compila el backend y el frontend, y reinicia. No hay permisos nuevos.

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
cd backend && npm run lint         # ESLint; `npm run lint:fix` corrige
cd frontend && npm test           # Vitest
```

GitHub corre lint, build, pruebas, e2e y Docker en cada PR y en cada cambio a `main`.

## Documentación

- [Índice de la documentación](docs/vault/Index.md)
- [Documentación del sistema](DOCUMENTACION_SISTEMA.md)
- Decisiones: de [ADR-011](docs/vault/Decisiones/ADR-011-fase-1-caja-y-ventas.md) a
  [ADR-014](docs/vault/Decisiones/ADR-014-fase-4-avanzado.md) cubren las fases de v3.0,
  [ADR-015](docs/vault/Decisiones/ADR-015-fase-5-mermas.md) la fase de mermas de v3.1,
  [ADR-016](docs/vault/Decisiones/ADR-016-fase-6-huecos.md) la Fase 6 de v3.2 y
  [ADR-017](docs/vault/Decisiones/ADR-017-fase-7-agentes.md) los agentes por departamento.
