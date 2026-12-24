# Módulos

Ver también: [[Index]] · [[Arquitectura]] · [[Integraciones]]

44 módulos backend (`backend/src/app.module.ts`), organizados como en la sidebar (`frontend/src/components/layout/Sidebar.tsx`) — 6 secciones.

## 🛒 POS PDV
`sales` (venta directa) · `cortes` (cortes de caja) · `cajas`

## 🧾 Ventas
`sales` (historial) · `pedidos` (pre-venta) · rutas de reparto · `remisiones` · facturación (`cfdi`) · `clients` · `accounts-receivable` (CxC + antigüedad) · `crm` (pipeline/actividades/recordatorios) · `ecommerce` · `commissions` · `metodos-pago`

## 📦 Comercialización e Inventarios
`products` (+ categorías, precios masivos, Resurtido: proveedores, costo y punto de reorden — ver [[Decisiones/ADR-018-resurtido]]) · `warehouses` (marcas, unidades) · `inventory` (existencias, movimientos, traspasos, lotes) · `promotions` · `cotizaciones` · `devoluciones`

## ⚙️ Administración
`purchases` (órdenes, recepciones, solicitudes) · `ocr` (OCR facturas proveedor — ver [[Integraciones]]) · `providers` · `accounts-payable` · `presupuestos` · `sucursales` · `tenant` (SaaS, incipiente) · `notifications` (email) · `workflow` (BPM) · `backup` · `carta-porte` · `contable` (cuentas, pólizas, balanza)

## 📊 Reportería (Dirección)
`dashboard` (KPIs, BI, IA predictiva) · `reports` (+ financieros) · `audit` · `cfdi` · `agentes` (mapa de los agentes por departamento y órdenes por autorizar — ver [[Decisiones/ADR-017-fase-7-agentes]])

## 🔒 Seguridad y Configuración
`users` · `roles` · `configuracion` · `seguridad` (2FA) · `auth`

## Módulos "de soporte" (no aparecen directo en sidebar)
`ai` (chat asistente — ver [[Integraciones]]) · `whatsapp` (ver [[Integraciones]]) · `websockets` (notificaciones tiempo real) · `common` (guards/decorators compartidos) · `health` (`/api/v1/health`)

---

## Nivel de madurez observado (2026-08-07)

No todos los módulos tienen el mismo tamaño ni robustez. Basado en líneas de código del servicio principal, tal como se documentó al momento de la revisión:

| Módulo | Tamaño | Nota |
|---|---|---|
| `pospdv` | 488 líneas | El módulo más grande — parece el más desarrollado |
| `contable` | 255 líneas | Contabilidad básica pero razonable |
| `ecommerce` | 230 líneas | Sin conector a plataforma externa real (Shopify/WooCommerce) — API propia |
| `crm` | 205 líneas | CRUD + lógica de pipeline completa |
| `workflow` | 163 líneas | Motor genérico simple, no un BPM engine completo |
| `carta-porte` | 84 líneas | Básico — verificar cumplimiento del esquema SAT vigente antes de producción |
| `presupuestos` | 81 líneas | Básico |
| `tenant` | 65 líneas | Solo modelo de datos — sin auditoría de aislamiento entre tenants |
| `cajas` | 33 líneas | Muy pequeño — revisar si está completo |

**Implicación**: antes de vender cualquiera de los módulos pequeños (`cajas`, `tenant`, `presupuestos`) como "listo para producción", conviene una revisión funcional dedicada — no asumir que 44 módulos = 44 funcionalidades completas.

## Revisión de riesgo — 2026-08-07

Revisión dedicada de los 44 módulos buscando huecos funcionales reales, en dos rondas el mismo día. Resultado completo en [[Decisiones/ADR-003-revision-riesgo-modulos]], [[Decisiones/ADR-004-endpoints-sin-guardia-y-huecos-medios]] y [[Roadmap]]. Resumen:

- **Ronda 1 — riesgo crítico**: auditoría nunca se escribía (`audit`), 2FA roto en algoritmo y enforcement (`seguridad`), backup sin restore/automatización (`backup`), bug de filtro por categoría en comisiones (`commissions`)
- **Ronda 2 — controladores sin guard + permisos fantasma**: `workflow` y `notifications` no tenían ningún `JwtAuthGuard` (cualquiera podía crear/ejecutar instancias de workflow o disparar emails, sin autenticarse). Peor aún: `tenant.controller.ts` usaba permisos (`admin.*`) que **nunca existieron en el seed** — el módulo entero era inalcanzable para todos, incluido ADMIN, y sus links en el sidebar (junto con Workflow y Email) eran invisibles para cualquier usuario. `purchases.cancel` y los pagos de CxC/CxP tenían el mismo problema — funciones de dinero real que nadie podía ejecutar
- **Ronda 2 — funcionalidad agregada**: `workflow` gana creación de definiciones nuevas desde el admin; `reports` exporta ahora los reportes financieros; `ecommerce` resuelve el almacén dinámicamente en vez de asumir `almacenId: 1`
- **Ronda 3 (2026-08-10)**: `carta-porte` ya valida clave de unidad contra catálogo SAT sembrado (antes vacío) + formato de CP/placa. `tenant` auditado a fondo — se confirmó que no existía ningún mecanismo de aislamiento — ver [[Decisiones/ADR-005-catalogos-sat-y-tenant]]
- **Ronda 4 (2026-08-10, mismo día)**: se implementó el aislamiento multi-tenant real (`TenantScopeService` + `Usuario.tenantId`) y se aplicó a **15 módulos**: los 13 de la primera tanda (`sales`, `inventory`, `purchases`, `accounts-receivable`, `dashboard`, `pedidos`, `cortes`, `cajas`, `cotizaciones`, remisiones/facturas, `reports`, `pospdv`, `devoluciones`) más `accounts-payable` (CxP) y el panel admin de `ecommerce`, tras agregarles `sucursalId` propio (ver [[Decisiones/ADR-007-cxp-y-ecommerce-aislados]]). De paso se encontró y corrigió un bug real de FK en `purchases.service.ts::receive()` — la CxP se vinculaba a la tabla equivocada (`RecepcionCompra` en vez de `FacturaProveedor`). Sin excepciones pendientes por diseño de datos. Razonamiento completo en [[Decisiones/ADR-006-aislamiento-multi-tenant]]
- **Ronda 5 (2026-08-11, "todos")**: los dos huecos de arriba se cerraron — `Producto.claveProdServ` con validación en Carta Porte, y `EmailPage.tsx` completo (`EmailLog` + `EmailConfiguracion` editable desde BD). De paso: CI descubierto sin correr tests nunca (corregido), logging estructurado, rate limiting documentado (ya existía), ícono de Electron roto (corregido, empaquetado sigue bloqueado por permisos de Windows), Dockerfile reescrito a multi-stage (sin poder probarlo, Docker no disponible aquí). Ver [[Decisiones/ADR-008-todos-los-pendientes-accionables]]
- **Pendiente real, sin resolver**: los 5 puntos que necesitan credenciales/infraestructura externa (CFDI, IA, WhatsApp/SMTP reales, servicio de Windows, HTTPS) — ninguno es alcanzable sin acción del usuario
- **Módulos pequeños verificados como completos para su alcance**: `cajas`, `metodos-pago`, `promotions`, `cotizaciones`, `devoluciones`, `solicitudes-compra`, `presupuestos` — CRUD reales contra Prisma con validaciones de negocio, no placeholders
