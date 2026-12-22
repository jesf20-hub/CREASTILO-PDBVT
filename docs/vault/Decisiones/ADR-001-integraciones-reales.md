# ADR-001 — Reemplazar simulaciones de IA/WhatsApp/OCR/Email por integraciones reales

Ver también: [[../Index]] · [[../Integraciones]]

**Fecha**: 2026-08-07
**Estado**: Implementado

## Contexto

Al revisar el proyecto se encontró que 4 módulos que aparentaban ser funcionalidad completa eran en realidad simulaciones:

- **AI**: motor de reglas por palabras clave, sin conexión a ningún LLM
- **WhatsApp**: generaba un link `wa.me`, nunca enviaba el mensaje
- **Email**: solo registraba el correo en log, nunca lo enviaba
- **OCR**: además de no soportar PDF real, tenía un **bug**: el regex de extracción de XML CFDI solo capturaba el texto *después* de cada tag, nunca sus atributos — por lo que RFC/Folio/Total siempre salían vacíos (confirmado con un test antes/después del fix)

## Decisión

Para cada módulo, agregar la integración real como **capa opcional sobre el comportamiento anterior**, nunca reemplazándolo sin fallback:

- Si las credenciales están en `.env` → usa el servicio real (Twilio, SMTP, Anthropic)
- Si no están → cae automáticamente al comportamiento anterior (link simulado / log / mensaje de ayuda), **sin lanzar error**

Se eligió este patrón (en vez de exigir credenciales obligatorias) porque:
1. El proyecto sigue siendo usable en desarrollo sin necesidad de cuentas de terceros
2. Un despliegue a producción sin alguna credencial no rompe el sistema, solo pierde esa funcionalidad puntual
3. Es más fácil de probar: cada servicio tiene una rama de test para "con credenciales" y otra para "sin credenciales" (ver [[../Testing]])

## Alternativas consideradas

- **Exigir todas las credenciales desde el arranque** (fail-fast) — descartada: demasiado rígido para desarrollo local y para un ERP que algunos clientes usarán sin WhatsApp/IA habilitados
- **Feature flags explícitos** (`FEATURE_AI_ENABLED=true`) — descartada por redundante: la presencia/ausencia de la API key ya es la señal natural

## Consecuencias

- `backend/.env.example` ahora documenta todas las variables nuevas
- Cada servicio expone su modo actual en la respuesta (`mode: 'SMTP' | 'DEV_LOG'`, `mode: 'TWILIO' | 'SIMULATED'`) — el frontend podría usar esto para mostrar un indicador de "modo simulado" si se decide en el futuro
- El chat IA usa `claude-opus-5` con `effort: low` y thinking deshabilitado (latencia baja, es una respuesta corta, no un flujo agéntico)
