# ADR-002 — Jest con Prisma mockeado + Playwright para E2E (no un solo framework)

Ver también: [[../Index]] · [[../Testing]]

**Fecha**: 2026-08-07
**Estado**: Implementado (parcialmente — ver [[../Roadmap]])

## Contexto

El proyecto ya traía Jest configurado en el backend (2 archivos, casi sin aserciones reales) y Vitest en el frontend (1 archivo). Al pedir "llevar el proyecto a otro nivel" con herramientas de testing (incluyendo TestSprite, mencionado por el usuario), había que decidir dónde entra cada capa.

## Decisión

Tres capas, cada una con su herramienta y su propósito, sin intentar que una sola cubra todo:

| Capa | Herramienta | Qué prueba | Habla con BD real |
|---|---|---|---|
| Unitaria backend | Jest + `ts-jest`, ya presente | Lógica de negocio aislada (login, extracción OCR, fallback de email) | No — `PrismaService` mockeado |
| Componentes frontend | Vitest, ya presente | Componentes React aislados | N/A |
| End-to-end | Playwright, agregado esta sesión | Flujos completos en navegador real (login, navegación) | Sí — necesita backend + BD sembrada |

No se agregó TestSprite como dependencia de código porque requiere una cuenta y API key propias del usuario — se documentó el comando de instalación en `MCP_SETUP.md` para que se conecte como MCP y complemente (no reemplace) esta base de tests versionados en el repo.

## Por qué mockear Prisma en vez de usar una BD de test real

Se consideró usar una base de datos de test (como hace el CI con Postgres 16 en Docker) para todos los tests unitarios. Se descartó para los tests **unitarios** por velocidad y aislamiento: los 21 tests del backend corren en ~5 segundos sin necesitar Postgres levantado. Una BD de test real sigue siendo el enfoque correcto para pruebas de integración más profundas (no agregadas aún, ver [[../Roadmap]]) y es lo que ya usa el CI para validar que el schema de Prisma funciona de punta a punta.

## Consecuencias

- Los tests nuevos son rápidos y no dependen de que Postgres esté corriendo localmente — se pueden correr en cualquier máquina con `npm test`
- El test de OCR (`ocr.service.spec.ts`) sirve como **regresión permanente** del bug de regex encontrado esta sesión — si se reintroduce, el test lo detecta antes de llegar a producción
- Playwright sí necesita el stack completo corriendo — es la capa que cierra la brecha que el mockeo deja abierta (¿realmente funciona el flujo completo?)
- Pendiente: integrar ambos runners (Jest del backend, Vitest del frontend, y eventualmente Playwright) al pipeline de CI — hoy CI solo corre Jest
