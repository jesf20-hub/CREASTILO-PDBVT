# ADR-015 — Fase 5: mermas como en el CRM (utilidad real, devoluciones, lotes, faltantes, catálogo y reportes)

Ver también: [[../Index]] · [[Decisiones/ADR-014-fase-4-avanzado]] · [[Decisiones/ADR-012-fase-2-reparto]]

**Fecha**: 2026-12-22
**Estado**: Implementado y publicado (un commit por punto, `4faadb6` a `182ede3`; unido a `main` por fast-forward y subido; sale en la versión `v3.1`)

## Contexto

El CRM Abarrotera gira alrededor de la merma: cuánto se pierde, por qué y cuánto le quita a la utilidad. El ERP ya registraba mermas con motivo y costo por PEPS, pero la merma no aparecía en la utilidad. Tampoco salía de las devoluciones, de los lotes caducados ni de los faltantes de traspaso y de ruta. Son seis puntos:

| Punto | Qué | Commit |
|---|---|---|
| 1 | Utilidad real después de merma | `4faadb6` |
| 2 | Devolución con renglón revendible o merma | `6f79a6d` |
| 5 | Catálogo de 8 motivos de merma con código | `04f4eee` |
| 3 | Dar de baja un lote desde Lotes | `aeaf03f` |
| 4 | Faltantes de traspaso y de ruta como merma | `fd0f77b` |
| 6 | Reporte de ajustes y mermas, merma en el dashboard, Shift+F8 y costo estimado | `182ede3` |

No hay permisos nuevos: se usan `reports.read`, `mermas.read` y `mermas.create`.

## Decisiones

### Utilidad real (1)

- `GET /reports/rentabilidad`: ingresos menos costo de venta menos devoluciones es la utilidad bruta; la utilidad real es la bruta menos la merma activa a costo. Da el resumen y el detalle por producto, ordenado de menor a mayor utilidad real.
- Las ventas se cuentan por día de la tienda y por sucursal; las mermas, por almacén de esa sucursal. Una merma cancelada no cuenta.

### Devoluciones (2)

- Cada renglón devuelto tiene condición `REVENDIBLE` (por omisión, como antes) o `MERMA`, y la merma exige motivo.
- El renglón en merma regresa primero al inventario de los mismos lotes de los que salió y luego sale como merma de esos mismos lotes (`salida` con `deLotes`). Así el costo de la merma es el de la venta y la caducidad no se mezcla con PEPS.
- La merma guarda su origen (`origenTipo` = `DEVOLUCION` y `origenId` = renglón). Aplica igual en `/devoluciones` y en la devolución de la caja (F12).
- Ya no se puede devolver más de lo vendido menos lo devuelto antes.

### Catálogo de motivos (5)

- `Motivo.codigo` es único por tipo. Los 8 motivos del CRM se siembran con código fijo: podrido, golpeado, deshidratado, selección, merma de peso, caducado, plaga y robo.
- Robo/faltante es evitable; deshidratado, selección y merma de peso no lo son.
- La siembra (`prisma/motivos-merma.ts`) se puede repetir: liga los motivos que ya existían por nombre y no pisa los cambios que hizo el usuario.
- El sistema busca motivos por código (`caducado`, `podrido`, `robo`), no por nombre. Así se pueden renombrar sin romper nada.

### Baja de lote (3)

- `POST /mermas/lote/:loteId` da de baja todo lo que queda del lote, como una merma de ese lote.
- Sin motivo, se usa "caducado" si el lote ya venció y "podrido" si no. El lote queda `VENCIDO` o `AGOTADO`.
- Se deshace cancelando la merma.

### Faltantes (4)

- **Antes:** en un traspaso, lo que no llegaba se quedaba en el origen sin explicación. En una ruta, al cerrarla todo lo de la camioneta "regresaba" al almacén aunque no estuviera.
- **Traspasos:** al recibir con faltante, entra al destino todo lo enviado y lo que falta sale como merma desde el destino, con el motivo elegido. Si no se elige motivo, se usa "robo".
- **Rutas:** al cerrar, se captura lo que no regresó. Eso sale como merma desde la camioneta antes de regresar el resto. No puede ser más de lo que lleva la camioneta.
- La contabilidad ve estas pérdidas por la merma, igual que cualquier otra merma.

### Reportes, dashboard y caja (6)

- `GET /reports/ajustes-mermas` junta los ajustes de conteo (sobrantes y faltantes) y las mermas activas, todo a costo y con signo, con totales.
- No cuenta dos veces lo que regresa al cancelar una merma: esos movimientos tienen `referenciaTipo` `MERMA` y se excluyen.
- El dashboard muestra "Merma de hoy" (costo, registros, parte evitable) y "Utilidad real del mes". El resumen financiero muestra la utilidad bruta, la merma y la utilidad real.
- `GET /mermas/estimar` calcula, sin guardar nada, cuánto costaría la merma por PEPS. El formulario lo muestra y no deja registrar si no alcanza la existencia.
- En la caja, **Shift+F8** abre Mermas con el formulario listo. F8 sigue siendo cobrar y las teclas F1–F12 ya estaban ocupadas. Si hay una venta en curso, pide confirmar.

## Al actualizar una instalación

- `prisma db push` avisa por el único nuevo `(tipo, codigo)` de `motivos` y hay que darle `--accept-data-loss`. La columna es nueva y está vacía, así que no se pierde nada.
- Después correr `npx ts-node prisma/motivos-merma.ts`, o el seed, para ligar y crear los 8 motivos.

## Límites conocidos

Todos estos se cerraron en la Fase 6: ver [[Decisiones/ADR-016-fase-6-huecos]].

- **Mermas de las tiendas.** Las mermas no se sincronizan de la tienda a la nube. La utilidad real de la nube no incluye la merma de las tiendas con servidor propio.
- **Devolución en la caja y crédito.** La devolución de la caja no ajusta la cuenta por cobrar de una venta a crédito. Esto ya pasaba antes de esta fase.
- **Descuentos.** `/devoluciones` no considera el descuento del renglón al calcular el importe. Esto ya pasaba antes de esta fase.
- **Ajustes de inventario y lotes.** Los ajustes de inventario no mueven lotes. Esto ya pasaba antes de esta fase.
- **Caducidad de un lote que vuelve a entrar.** Si entra mercancía a un lote que ya existe, su caducidad no cambia.
- **Día de las ventas en el dashboard.** Las cifras de ventas del dashboard usan el día del servidor, no el de la tienda. La merma ya usa el día de la tienda.

## Pruebas

- Backend: 41 suites, 275 pruebas. Lo nuevo está en:
  - `rentabilidad.service.spec.ts`
  - `merma-devolucion.spec.ts`
  - `motivos-merma.spec.ts`
  - `ajustes-mermas.service.spec.ts`
  - `inventario-lotes.service.spec.ts` (`resto`)
- Frontend: tsc limpio y 19 pruebas de vitest.
- Prueba de punta a punta contra la base de demo, con el servidor en 3100: 67/67 en los puntos 1, 2, 3, 4 y 6.
- Revisión en el navegador:
  - dashboard con merma y utilidad real;
  - reporte de ajustes y mermas;
  - formulario de merma con costo estimado y aviso de existencia;
  - Shift+F8 desde la caja;
  - baja de lote.
