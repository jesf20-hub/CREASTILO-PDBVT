# ADR-005 — Catálogos SAT sembrados + hallazgo real sobre aislamiento multi-tenant

Ver también: [[../Index]] · [[../Roadmap]] · [[../Modulos]] · [[Decisiones/ADR-004-endpoints-sin-guardia-y-huecos-medios]]

**Fecha**: 2026-08-10
**Estado**: Catálogos SAT y validación de Carta Porte implementados. Aislamiento multi-tenant: **auditado y documentado, no implementado** — ver la sección de abajo, es una decisión de producto pendiente.

## Parte 1 — Catálogos SAT (`cfdi_catalogos`) nunca se sembraban

`CfdiService.getCatalogo(tipo)` ya existía y consultaba el modelo `CfdiCatalogo`, pero nada lo poblaba — `GET /cfdi/catalogos/:tipo` siempre devolvía `[]` en cualquier instalación nueva. Se agregó un seed con un **subconjunto curado** (35 registros) de `FORMA_PAGO`, `METODO_PAGO`, `REGIMEN_FISCAL`, `USO_CFDI` y un tipo nuevo `CLAVE_UNIDAD` (pensado para Carta Porte e inventario).

**Esto NO es el catálogo oficial completo del SAT** — `c_RegimenFiscal` tiene ~20 claves reales (el subconjunto cubre las más comunes), pero `c_UsoCFDI` tiene ~30, `c_FormaPago` ~30, y `c_ClaveUnidad` (`c_ClaveUnidad` completo) tiene **más de 1,600 claves** y `c_ClaveProdServ` **más de 52,000**. Importar los catálogos oficiales completos requiere descargar los archivos publicados por el SAT (Excel/XML, se actualizan periódicamente) y cargarlos — una tarea de importación de datos, no de código, y deliberadamente fuera de esta ronda.

### Carta Porte gana validación real (parcial)

Con los catálogos sembrados, `CartaPorteService.create()` ahora valida `unidad` de cada mercancía contra `CLAVE_UNIDAD` sembrado — una clave no reconocida rechaza la solicitud antes de guardar. También se agregó validación de formato (no de existencia en catálogo) para `cp` (5 dígitos) y `placa` vehicular (alfanumérica, 5-10 caracteres) en el DTO.

**Lo que sigue sin validarse**: la clave de producto/servicio (`ClaveProdServ`) de cada mercancía — el modelo `Producto` no tiene ningún campo para guardarla (`claveProdServ`, `claveSat`, etc. no existen en el schema). Agregarlo requeriría una migración de Prisma y, más importante, que alguien capture esa clave por producto — es trabajo de captura de datos además de código. Queda en [[../Roadmap]].

## Parte 2 — Aislamiento multi-tenant: no es que "no esté confirmado", es que no existe

El roadmap decía "no está confirmado que las queries filtren consistentemente por tenant". Al auditar el código la conclusión es más fuerte: **no hay ningún mecanismo de aislamiento por tenant en ejecución, en ningún punto del sistema.**

Evidencia concreta:

1. `tenantId` como campo **solo existe en `TenantSucursal`** (la tabla de unión tenant↔sucursal). Ningún otro modelo del schema —ni `Usuario`, ni `Venta`, ni `Producto`, ni ninguno de los 84 modelos— tiene `tenantId`. No hay forma de preguntarle a un registro "¿de qué tenant eres?" salvo a través de su sucursal.
2. `TenantService.resolveTenant(subdomain)` (que resuelve un tenant a partir del subdominio de la petición) **no se llama desde ningún middleware, guard o interceptor** — se confirmó con `grep -rn "resolveTenant"` en todo `src/`, cero resultados fuera de su propia definición. Nada adjunta el tenant resuelto al `request` para que los servicios lo usen.
3. Yendo un nivel más abajo: **tampoco hay aislamiento por sucursal** en las lecturas. `SalesService.findAll()` (y el patrón se repite en la mayoría de los módulos revisados) arma su `where` solo con filtros que el cliente decide mandar (`estatus`, `clienteId`, fechas) — nunca con un `sucursalId` derivado del usuario autenticado. Cualquier usuario con permiso `sales.read` puede ver las ventas de **todas** las sucursales, pase lo que pase en `TenantSucursal`.

En resumen: hoy el sistema es, en la práctica, una sola vista de datos compartida entre todas las sucursales para cualquier usuario con el permiso correspondiente. El módulo `tenant` es una pantalla de administración (CRUD de tenants + asignación de sucursales) que no tiene ningún efecto sobre qué datos ve cada quien.

### Por qué no lo implementé esta ronda

Conectar el aislamiento de verdad implica decisiones de arquitectura que cambian el resto del trabajo, no solo agregar un `where` más:

- **¿El aislamiento es por tenant (SaaS multi-cliente) o basta con por sucursal (una sola empresa, varias tiendas)?** Son modelos de negocio distintos. Si la intención real es "una empresa con varias sucursales que todas ven todo" (común en un ERP de una sola comercializadora), el módulo `tenant` sobra o es para un futuro producto SaaS que todavía no se decide construir.
- **Si es SaaS real**: hay que decidir el mecanismo — ¿resolver el tenant por subdominio (como ya sugiere `resolveTenant`) y adjuntarlo al JWT al hacer login? ¿O added `tenantId` a `Usuario` directamente? Y luego, ¿se aplica el filtro en cada servicio manualmente (bajo riesgo de olvidar alguno, como ya pasó con los permisos en [[ADR-004-endpoints-sin-guardia-y-huecos-medios]]) o vía Row-Level Security de Postgres (más robusto, pero requiere tocar cada tabla y las políticas RLS)?
- **El costo de hacerlo mal es alto y silencioso**: un aislamiento parcial (filtrado en 30 de 44 módulos, por ejemplo) es peor que no tener nada, porque da la impresión de que los datos están segregados cuando en realidad hay fugas. No es un cambio para apurar en el resto de una sesión ya larga.

### Recomendación

Antes de escribir código: decidir con el usuario si `tenant` es (a) una funcionalidad SaaS real que se va a completar, (b) un stub que se puede quitar del sidebar/roadmap por ahora, o (c) se re-interpreta como "sucursal" y el aislamiento que hace falta es más simple (cada usuario solo ve su propia sucursal, sin necesidad del concepto de tenant). La respuesta cambia qué se construye — ver la pregunta en el chat.

## Consecuencias

- 46 tests de backend (antes 41) — nuevo: `carta-porte.service.spec.ts`
- `prisma/seed.ts`: seed de `cfdi_catalogos` (35 registros) — verificado corriendo `npx prisma db seed` contra Postgres local
- El hallazgo de aislamiento no resultó en código nuevo a propósito — resultó en una pregunta de producto documentada aquí y planteada directamente al usuario
