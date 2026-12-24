# ERP Abarrotes — Vault de Documentación

> Este vault es compatible con [Obsidian](https://obsidian.md): abre la carpeta `docs/vault/` como vault ("Open folder as vault") y los enlaces `[[...]]` quedarán navegables con grafo incluido. También se lee bien como Markdown normal en GitHub/VSCode.
>
> Última actualización: 2026-12-23

## Mapa de contenido

- [[Arquitectura]] — stack tecnológico, cómo se comunican backend/frontend/Electron
- [[Modulos]] — los 44 módulos del backend organizados por sección de sidebar
- [[Base-de-Datos]] — 84 modelos Prisma, diagrama ER de las tablas centrales
- [[Integraciones]] — estado real de CFDI, IA, WhatsApp, OCR, Email (qué es real vs. qué falta configurar)
- [[Testing]] — estrategia de pruebas y qué cubre cada capa
- [[Roadmap]] — pendientes priorizados
- [[Decisiones/ADR-001-integraciones-reales]] — por qué se reemplazaron las simulaciones de IA/WhatsApp/OCR/Email
- [[Decisiones/ADR-002-estrategia-testing]] — por qué Jest + Playwright y no solo uno
- [[Decisiones/ADR-003-revision-riesgo-modulos]] — auditoría que nunca se escribía, 2FA roto, backup sin restore, bug de comisiones
- [[Decisiones/ADR-004-endpoints-sin-guardia-y-huecos-medios]] — 2 controladores sin autenticación + permisos sembrados que nunca coincidían con el código (Tenants/Workflow/Email invisibles para todos)
- [[Decisiones/ADR-005-catalogos-sat-y-tenant]] — catálogos SAT nunca sembrados + hallazgo de que el aislamiento multi-tenant no existe en ningún punto del sistema
- [[Decisiones/ADR-006-aislamiento-multi-tenant]] — implementación real del aislamiento (TenantScopeService), aplicado a 13 módulos
- [[Decisiones/ADR-007-cxp-y-ecommerce-aislados]] — las 2 excepciones de ADR-006 (CxP, ecommerce admin) resueltas agregando `sucursalId`; bug real de FK encontrado y corregido de paso
- [[Decisiones/ADR-008-todos-los-pendientes-accionables]] — CI que nunca corría tests, logging estructurado, EmailPage completo, Carta Porte con clave de producto/servicio, backfill, +24 tests, ícono de Electron roto, Dockerfile de una sola etapa
- [[Decisiones/ADR-009-docker-verificado]] — Docker probado de verdad: bug de OpenSSL en Prisma, backend que se caía contra BD nueva, y `docker-compose.prod.yml` sirviendo 500 en `/`
- [[Decisiones/ADR-010-electron-empaquetado-resuelto]] — Modo Desarrollador de Windows activado, empaquetado de Electron completo, decisión de bundlear `.env` para uso propio (no distribución a terceros)
- [[Decisiones/ADR-011-fase-1-caja-y-ventas]] — Fase 1 traída del CRM: PIN de supervisor, margen mínimo, PEPS, crédito en POS, retiros con límite, catálogo de motivos
- [[Decisiones/ADR-012-fase-2-reparto]] — Fase 2 traída del CRM: rutas de reparto con camioneta como almacén, traspasos con recepción y faltantes, visitas de vendedores, mermas con motivo y costo
- [[Decisiones/ADR-013-fase-3-finanzas]] — Fase 3 traída del CRM: pólizas automáticas por documento, contabilidad electrónica (XML del SAT), bancos con conciliación por CSV, nómina con ISR e IMSS
- [[Decisiones/ADR-014-fase-4-avanzado]] — Fase 4 traída del CRM: listas de precios, paquetes, transformaciones, filtros de reportes, báscula y cajón, app del celular sin señal, sucursales con servidor propio que se sincroniza
- [[Decisiones/ADR-015-fase-5-mermas]] — Fase 5 traída del CRM: utilidad real después de merma, devoluciones en merma, baja de lotes, faltantes de traspaso y ruta, catálogo de 8 motivos, reporte de ajustes y mermas
- [[Decisiones/ADR-016-fase-6-huecos]] — Fase 6, huecos de cifras y de lotes: mermas de la tienda en la nube, devolución a crédito y con descuento, día del dashboard, ajustes que mueven lotes, caducidad al reingresar, lotes agotados
- [[Decisiones/ADR-017-fase-7-agentes]] — Fase 7, agentes por departamento: Almacén, Compras y Finanzas preparan el resurtido en un grafo y una persona autoriza; IA local opcional con Ollama
- [[Decisiones/ADR-018-resurtido]] — Resurtido: varios proveedores preferidos por producto (gana el más barato de ellos), costo que se actualiza al recibir y captura del punto de reorden
- [[Decisiones/ADR-019-credito-entre-sucursales]] — Crédito entre sucursales: la nube suma el saldo del cliente de todas las tiendas y lo baja a cada una; cada cuenta se cobra en la tienda que vendió

## Cómo se relaciona con los demás documentos del repo

Este vault **no reemplaza** `CONTEXTO.md`, `DOCUMENTACION_SISTEMA.md` ni `FASE1_ARQUITECTURA.md` — los complementa:

| Documento | Para qué sirve |
|---|---|
| `CONTEXTO.md` | Bitácora cronológica: qué se probó, qué bugs se corrigieron, cuándo |
| `DOCUMENTACION_SISTEMA.md` | Descripción funcional del sistema (qué hace, para quién) |
| `FASE1_ARQUITECTURA.md` | Diseño de arquitectura de la fase inicial del proyecto |
| **Este vault** | Referencia viva, navegable y enlazada — el punto de entrada para entender el proyecto hoy |

Si algo en este vault contradice `CONTEXTO.md`, gana `CONTEXTO.md` en fechas/hechos puntuales — actualiza ambos si corriges algo.
