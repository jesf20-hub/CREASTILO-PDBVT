# Integraciones externas

Ver también: [[Index]] · [[Modulos]] · [[Decisiones/ADR-001-integraciones-reales]]

Estado a 2026-08-07. Los 5 módulos que dependen de servicios externos ya tienen **código de integración real** (no simulaciones) — lo único que falta es cargar credenciales. Todos degradan de forma segura si falta la credencial (no rompen la app).

| Integración | Servicio | Variables requeridas | Sin ellas... | Archivo |
|---|---|---|---|---|
| Facturación (CFDI 4.0) | Facturapi (PAC) | API Key vía UI → Configuración > CFDI (no en `.env`) | No se puede timbrar/cancelar; el resto del módulo CFDI funciona | `backend/src/cfdi/facturapi.service.ts` |
| Chat IA | Anthropic (Claude) | `ANTHROPIC_API_KEY` | Las preguntas fuera de las reglas rápidas solo muestran el menú de ayuda | `backend/src/ai/ai.service.ts` |
| WhatsApp | Twilio | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM` | Solo genera un link `wa.me`, no envía el mensaje | `backend/src/whatsapp/whatsapp.service.ts` |
| Email | SMTP (cualquier proveedor) | `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | Solo registra el correo en log (`DEV_LOG`), no lo envía | `backend/src/notifications/email.service.ts` |
| OCR de facturas proveedor | Local (sin servicio externo) | ninguna — funciona siempre | — | `backend/src/ocr/ocr.service.ts` |

Plantilla completa de variables: [[../../backend/.env.example|backend/.env.example]]

## Detalle por integración

### CFDI (Facturapi)
Ya estaba implementado antes de esta sesión — se confirmó que llama a la API real de Facturapi por HTTPS (`facturapi.service.ts`), con endpoints ya expuestos: `GET/PUT /cfdi/config`, `GET /cfdi/test-pac`. Solo falta que un usuario con permiso `configuracion.update` capture la API Key real desde la pantalla de Configuración CFDI.

### Chat IA (Anthropic)
Arquitectura híbrida: primero intenta responder con **reglas deterministas** por palabras clave (ventas de hoy, mejor cliente, productos agotados, CxC/CxP, utilidad del mes — gratis y rápido, sin dependencia externa). Si ninguna regla coincide, cae a **Claude (`claude-opus-5`)**, al que se le inyecta un snapshot de métricas reales del negocio en el system prompt para que no invente cifras. Modelo/params: `thinking: disabled`, `effort: low` (respuestas cortas, no es un flujo agéntico).

### WhatsApp (Twilio)
`sendMessage()` intenta usar el cliente de Twilio si las 3 variables están configuradas; si no, cae al comportamiento anterior (genera link `wa.me`). Se usan las plantillas ya existentes para: factura, recordatorio de pago, cotización, estado de cuenta, alerta de stock bajo.

### Email (SMTP)
`dispatch()` centraliza el envío — usado por `sendInvoice`, `sendPaymentReminder`, `sendLowStockAlert`. Con SMTP configurado, envía HTML real vía `nodemailer`; sin él, cae a `DEV_LOG` (solo log, no lanza error). La alerta de bajo stock ahora tiene destinatario real: `ADMIN_EMAIL` o el email de la empresa en `ConfiguracionGeneral`.

### OCR de facturas proveedor
No depende de ningún servicio externo — corre siempre localmente.
- **XML CFDI**: se corrigió un bug real de extracción (el regex nunca capturaba los atributos porque solo miraba el texto *después* del tag, no sus atributos — verificado con un test antes/después del fix).
- **PDF**: usa `pdf-parse` para extraer texto, más heurísticas de regex (RFC, folio, total, UUID) sobre facturas mexicanas estándar. Es heurístico — la fiabilidad depende del formato de cada proveedor; PDFs no estándar pueden requerir captura manual.

## Riesgo a vigilar

Si activas el MCP de GitHub (ver [[../../MCP_SETUP.md|MCP_SETUP.md]]) para automatizar releases, recuerda que ninguna de estas integraciones tiene tests automatizados todavía — ver [[Testing]] antes de automatizar despliegues que dependan de ellas.
