# ADR-013 — Fase 3: bancos, contabilidad electrónica y nómina (traídos del CRM Abarrotera)

Ver también: [[../Index]] · [[Decisiones/ADR-012-fase-2-reparto]]

**Fecha**: 2026-12-22
**Estado**: Implementado (rama `fase-3-finanzas`)

## Contexto

La Fase 3 del plan de 21 módulos cubre las finanzas: bancos y conciliación (1), contabilidad electrónica con pólizas automáticas y XML del SAT (10), y nómina (2). El modelo son los servicios de contabilidad, bancos y nómina del CRM. El ERP ya tenía catálogo de cuentas, pólizas manuales y balanza, pero nada generaba pólizas solo.

## Decisiones

### Motor de pólizas (`PolizaEngineService`)

- Toda póliza, manual o automática, pasa por `registrar`: valida que cuadre, que las cuentas sean de detalle y activas, y que el periodo esté abierto.
- Una póliza por documento: `origenTipo` + `origenId`. Se considera viva si está `APLICADA` y sin `anuladaAt`. Si ya hay una viva, `registrar` no hace nada.
- Un candado de PostgreSQL (`pg_advisory_xact_lock(4801)`) pone en fila las altas. El folio es `PREFIJO-AAAAMM-00001`, con numeración por tipo y mes.
- El periodo sale de la fecha (ejercicio y mes). Si no existe, se crea. `periodoId` en el DTO de póliza manual se ignora.
- Cancelar:
  - En periodo abierto, la póliza pasa a CANCELADA.
  - En periodo cerrado, la original queda APLICADA con `anuladaAt`, y una póliza REVERSA con fecha de hoy va al periodo abierto.
- Los reportes financieros siguen filtrando `APLICADA`: la original y su reversa se anulan entre sí.

### Pólizas automáticas (`PolizasAutoService.generar`)

Se generan con un botón, por rango de fechas (máximo un año), y se pueden repetir sin duplicar. Primero se anulan las de documentos cancelados.

| Origen | Cargo | Abono |
|---|---|---|
| Venta | Caja, Bancos (pagos no efectivo) y Clientes (parte a crédito) | Ventas 16% / 0% por proporción de líneas; IVA cobrado o no cobrado según la parte a crédito |
| Cobro a cliente | Caja o Bancos; IVA no cobrado → cobrado | Clientes |
| Costo del día | Costo de venta y mermas | Inventario |
| Recepción de compra | Inventario e IVA pendiente | Proveedores |
| Factura de proveedor sin recepción | Inventario e IVA pendiente | Proveedores |
| Pago a proveedor | Proveedores; IVA pendiente → pagado | Caja o Bancos |
| Devolución | Devoluciones e IVA; inventario al costo | Clientes (lo aplicado a crédito) o Caja (reembolso); costo de venta |
| Nómina | Sueldos y cuotas patronales | Caja o Bancos (neto), ISR retenido, IMSS por pagar, acreedores |
| Movimiento de banco manual | Según la cuenta contraria elegida | |

- Costo del día: una póliza por día (`origenId` = AAAAMMDD). Si la cifra del día cambió, se anula la anterior y se hace otra.
- Las cuentas salen de 20 **cuentas automáticas** (`CuentaRol`: CAJA, BANCOS, CLIENTES, VENTAS_16, etc.), que se cambian en pantalla.
- Una cuenta bancaria con cuenta contable propia la usa en lugar de BANCOS.

### Contabilidad electrónica (Anexo 24)

- Cada cuenta lleva `codigoSat` (código agrupador). El catálogo base (`prisma/catalogo-contable.ts`, 55 cuentas) trae uno propuesto. La siembra no pisa lo ya capturado.
- La balanza calcula el saldo inicial (saldo inicial de la cuenta + movimientos anteriores), acumula en las cuentas de grupo y aplica la naturaleza. Los totales cuentan sólo cuentas de detalle.
- Exportaciones:
  - XML de catálogo (CT), balanza normal o complementaria (BN/BC) y pólizas (PLZ) con tipo de solicitud AF, FC, DE o CO y su número.
  - CSV de pólizas.
- El XML de catálogo se niega si falta algún código SAT. Todos se niegan si no hay RFC de la empresa (CFDI activo o Configuración).
- Cierre del ejercicio: póliza de origen CIERRE al 31 de diciembre contra Resultado del ejercicio.

### Bancos

- Cuentas bancarias: sólo se guardan los últimos 4 dígitos.
- El libro de cada cuenta son sus movimientos (`MovimientoBancario`), con saldo corrido.
- **Por registrar**: pagos de ventas, cobros, pagos a proveedor y nóminas que no son efectivo y aún no están en ninguna cuenta. Se llevan a una cuenta uno por uno o juntos en un movimiento (el depósito de la terminal).
  - `MovimientoBancarioOrigen` es único por documento: no se puede registrar dos veces (409).
  - Cancelar el movimiento los regresa a pendientes.
- Movimiento manual (comisiones, intereses) contra una cuenta contable elegida: genera póliza MOV_BANCO.
- Estado de cuenta en CSV:
  - Detecta encabezados.
  - Cada línea lleva una huella con contador de ocurrencia, así que dos líneas iguales del mismo archivo cuentan las dos y reimportar no duplica.
- Conciliación automática por monto con signo, dentro de ±N días. También hay conciliación manual, deshacer, crear movimiento desde una línea y borrar línea.
- Un retiro de nómina no se cancela desde Bancos.

### Nómina

- Mismas fórmulas que el CRM:
  - ISR por la tarifa mensual equivalente (× 30.4 / días) con subsidio al empleo topado al ISR.
  - IMSS obrero 2.375% más 0.40% sobre el excedente de 3 UMA.
  - Costo patronal con tabla de cesantía y vejez 2026.
- Agregado: con salario mínimo el patrón paga la cuota obrera (LSS art. 36).
- Días pagados = días contratados en el periodo − faltas.
- Asistencia: los días ya pagados no se pueden cambiar.
- Nómina en BORRADOR (bono y otras deducciones editables) → PAGADA o CANCELADA.
  - Pagar por transferencia con cuenta crea el retiro en Bancos.
  - Sin cuenta, queda en "Por registrar".
- Parámetros (UMA, salario mínimo, factor de integración, prima de riesgo, subsidio) y tarifa de ISR se editan en pantalla.
- No timbra CFDI de nómina.

### Permisos

`contable.*` (antes la contabilidad usaba los de inventario y `contable` no se sembraba), `bancos.*` y `nomina.*`.

## Correcciones de paso

- No existían los endpoints PUT y DELETE de `/contable/cuentas/:id`, que la pantalla ya llamaba.
- El alta de cuenta mandaba `descripcion` (400 por la lista blanca). Además, las cuentas nuevas salían como de grupo y no aceptaban movimientos.
- Pólizas:
  - El folio podía repetirse entre periodos.
  - La pantalla buscaba el estatus `ACTIVA` y la ruta `/cancel`, que no existen.
  - El buscador no filtraba.
  - Las fechas salían un día antes en Chihuahua.
- La balanza sumaba cuentas de grupo y de detalle, lo que duplicaba los totales. También tomaba el rango de las fechas del periodo, y los periodos viejos terminan el día 1 del mes siguiente; ahora el rango sale de ejercicio y mes.
- Una devolución de venta a crédito no bajaba el saldo de CxC ni el del cliente.
- Las fechas de abonos y pagos se guardaban con el día UTC; ahora usan el día de negocio.
- El pago a proveedor no bajaba el saldo de la factura del proveedor.

## Verificación

- Backend: 191 pruebas pasan. Seis son nuevas, de nómina, con cifras calculadas a mano. Frontend: vitest y build pasan.
- E2E contra la base (93 comprobaciones):
  - Permisos.
  - Generación de pólizas por origen; todas cuadran, y repetir no duplica.
  - Venta cancelada: su póliza se anula y el costo del día se rehace.
  - Cierre de periodo con reversa.
  - Bancos completo: pendientes, agrupado, doble registro, CSV, conciliación, cancelaciones.
  - Nómina: cálculo, traslape, ajuste, pago con retiro, días cerrados.
  - Devolución a crédito; XML y cierre del ejercicio.
- Navegador:
  - Bancos: se registraron dos cobros en un depósito y se concilió automático contra el estado.
  - Nómina: las cuatro pestañas y el detalle.
  - Contabilidad electrónica: generar, cuentas automáticas y el aviso por falta de RFC.
  - Balanza, pólizas y cuentas.

## Pendiente

- Confirmar con el contador los códigos agrupadores (sobre todo 602.84, 603.84, 701.10 y 702.10), la tarifa de ISR y los parámetros de nómina.
- Validar los XML contra los XSD del SAT.
- CFDI de nómina (timbrado), traspasos entre cuentas bancarias, y que las devoluciones regresen lotes.
- Los cortes de caja no generan póliza propia: el efectivo sale de cada venta.
