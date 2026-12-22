/**
 * Catálogo de cuentas base y cuentas automáticas (Fase 3, ADR-013).
 *
 * Es el catálogo que ya usaba el ERP (seed-contable) más las cuentas que necesitan
 * las pólizas automáticas y la nómina. `sat` es el código agrupador del Anexo 24:
 * es un punto de partida y el contador debe revisarlo (se edita en Contabilidad → Cuentas).
 */
import { PrismaClient } from '@prisma/client';

type Cuenta = {
  codigo: string;
  nombre: string;
  tipo: 'ACTIVO' | 'PASIVO' | 'CAPITAL' | 'INGRESO' | 'COSTO' | 'GASTO';
  naturaleza: 'DEUDORA' | 'ACREEDORA';
  nivel: number;
  esDetalle: boolean;
  padre?: string;
  sat: string;
};

const D = 'DEUDORA' as const;
const A = 'ACREEDORA' as const;

export const CATALOGO_BASE: Cuenta[] = [
  { codigo: '100', nombre: 'ACTIVO', tipo: 'ACTIVO', naturaleza: D, nivel: 1, esDetalle: false, sat: '100' },
  { codigo: '110', nombre: 'ACTIVO CIRCULANTE', tipo: 'ACTIVO', naturaleza: D, nivel: 2, esDetalle: false, padre: '100', sat: '100.01' },
  { codigo: '111', nombre: 'EFECTIVO Y EQUIVALENTES', tipo: 'ACTIVO', naturaleza: D, nivel: 3, esDetalle: false, padre: '110', sat: '101' },
  { codigo: '111-001', nombre: 'Caja General', tipo: 'ACTIVO', naturaleza: D, nivel: 4, esDetalle: true, padre: '111', sat: '101.01' },
  { codigo: '111-002', nombre: 'Bancos', tipo: 'ACTIVO', naturaleza: D, nivel: 4, esDetalle: true, padre: '111', sat: '102.01' },
  { codigo: '112', nombre: 'CUENTAS POR COBRAR', tipo: 'ACTIVO', naturaleza: D, nivel: 3, esDetalle: false, padre: '110', sat: '105' },
  { codigo: '112-001', nombre: 'Clientes', tipo: 'ACTIVO', naturaleza: D, nivel: 4, esDetalle: true, padre: '112', sat: '105.01' },
  { codigo: '112-002', nombre: 'Documentos por Cobrar', tipo: 'ACTIVO', naturaleza: D, nivel: 4, esDetalle: true, padre: '112', sat: '106.01' },
  { codigo: '113', nombre: 'INVENTARIOS', tipo: 'ACTIVO', naturaleza: D, nivel: 3, esDetalle: false, padre: '110', sat: '115' },
  { codigo: '113-001', nombre: 'Almacen', tipo: 'ACTIVO', naturaleza: D, nivel: 4, esDetalle: true, padre: '113', sat: '115.01' },
  { codigo: '114', nombre: 'IMPUESTOS A FAVOR', tipo: 'ACTIVO', naturaleza: D, nivel: 3, esDetalle: false, padre: '110', sat: '118' },
  { codigo: '114-001', nombre: 'IVA Acreditable', tipo: 'ACTIVO', naturaleza: D, nivel: 4, esDetalle: true, padre: '114', sat: '118.01' },
  { codigo: '114-002', nombre: 'IVA Por Acreditar', tipo: 'ACTIVO', naturaleza: D, nivel: 4, esDetalle: true, padre: '114', sat: '119.01' },
  { codigo: '200', nombre: 'PASIVO', tipo: 'PASIVO', naturaleza: A, nivel: 1, esDetalle: false, sat: '200' },
  { codigo: '210', nombre: 'PASIVO A CORTO PLAZO', tipo: 'PASIVO', naturaleza: A, nivel: 2, esDetalle: false, padre: '200', sat: '200.01' },
  { codigo: '211', nombre: 'PROVEEDORES', tipo: 'PASIVO', naturaleza: A, nivel: 3, esDetalle: false, padre: '210', sat: '201' },
  { codigo: '211-001', nombre: 'Proveedores Nacionales', tipo: 'PASIVO', naturaleza: A, nivel: 4, esDetalle: true, padre: '211', sat: '201.01' },
  { codigo: '212', nombre: 'CUENTAS POR PAGAR', tipo: 'PASIVO', naturaleza: A, nivel: 3, esDetalle: false, padre: '210', sat: '205' },
  { codigo: '212-001', nombre: 'Acreedores Diversos', tipo: 'PASIVO', naturaleza: A, nivel: 4, esDetalle: true, padre: '212', sat: '205.01' },
  { codigo: '213', nombre: 'IMPUESTOS POR PAGAR', tipo: 'PASIVO', naturaleza: A, nivel: 3, esDetalle: false, padre: '210', sat: '208' },
  { codigo: '213-001', nombre: 'IVA Trasladado', tipo: 'PASIVO', naturaleza: A, nivel: 4, esDetalle: true, padre: '213', sat: '208.01' },
  { codigo: '213-002', nombre: 'IVA Por Trasladar', tipo: 'PASIVO', naturaleza: A, nivel: 4, esDetalle: true, padre: '213', sat: '209.01' },
  { codigo: '213-003', nombre: 'ISR Por Pagar', tipo: 'PASIVO', naturaleza: A, nivel: 4, esDetalle: true, padre: '213', sat: '216.01' },
  { codigo: '213-004', nombre: 'IMSS e INFONAVIT Por Pagar', tipo: 'PASIVO', naturaleza: A, nivel: 4, esDetalle: true, padre: '213', sat: '211.01' },
  { codigo: '300', nombre: 'CAPITAL CONTABLE', tipo: 'CAPITAL', naturaleza: A, nivel: 1, esDetalle: false, sat: '300' },
  { codigo: '310', nombre: 'CAPITAL SOCIAL', tipo: 'CAPITAL', naturaleza: A, nivel: 2, esDetalle: false, padre: '300', sat: '301' },
  { codigo: '311-001', nombre: 'Capital Social', tipo: 'CAPITAL', naturaleza: A, nivel: 3, esDetalle: true, padre: '310', sat: '301.01' },
  { codigo: '320', nombre: 'UTILIDADES RETENIDAS', tipo: 'CAPITAL', naturaleza: A, nivel: 2, esDetalle: false, padre: '300', sat: '304' },
  { codigo: '321-001', nombre: 'Utilidades Acumuladas', tipo: 'CAPITAL', naturaleza: A, nivel: 3, esDetalle: true, padre: '320', sat: '304.01' },
  { codigo: '322-001', nombre: 'Utilidad del Ejercicio', tipo: 'CAPITAL', naturaleza: A, nivel: 3, esDetalle: true, padre: '320', sat: '305.01' },
  { codigo: '400', nombre: 'INGRESOS', tipo: 'INGRESO', naturaleza: A, nivel: 1, esDetalle: false, sat: '400' },
  { codigo: '410', nombre: 'VENTAS', tipo: 'INGRESO', naturaleza: A, nivel: 2, esDetalle: false, padre: '400', sat: '401' },
  { codigo: '411-001', nombre: 'Ventas Nacionales', tipo: 'INGRESO', naturaleza: A, nivel: 3, esDetalle: true, padre: '410', sat: '401.01' },
  { codigo: '411-002', nombre: 'Devoluciones Sobre Ventas', tipo: 'INGRESO', naturaleza: D, nivel: 3, esDetalle: true, padre: '410', sat: '402.01' },
  { codigo: '411-003', nombre: 'Descuentos Sobre Ventas', tipo: 'INGRESO', naturaleza: D, nivel: 3, esDetalle: true, padre: '410', sat: '402.01' },
  { codigo: '411-004', nombre: 'Ventas Tasa 0%', tipo: 'INGRESO', naturaleza: A, nivel: 3, esDetalle: true, padre: '410', sat: '401.04' },
  { codigo: '420', nombre: 'OTROS INGRESOS', tipo: 'INGRESO', naturaleza: A, nivel: 2, esDetalle: false, padre: '400', sat: '702' },
  { codigo: '421-001', nombre: 'Productos Financieros', tipo: 'INGRESO', naturaleza: A, nivel: 3, esDetalle: true, padre: '420', sat: '702.10' },
  { codigo: '500', nombre: 'COSTO DE VENTAS', tipo: 'COSTO', naturaleza: D, nivel: 1, esDetalle: false, sat: '500' },
  { codigo: '511-001', nombre: 'Costo de Ventas', tipo: 'COSTO', naturaleza: D, nivel: 2, esDetalle: true, padre: '500', sat: '501.01' },
  { codigo: '511-002', nombre: 'Mermas', tipo: 'COSTO', naturaleza: D, nivel: 2, esDetalle: true, padre: '500', sat: '501.01' },
  { codigo: '600', nombre: 'GASTOS DE OPERACION', tipo: 'GASTO', naturaleza: D, nivel: 1, esDetalle: false, sat: '600' },
  { codigo: '610', nombre: 'GASTOS DE VENTA', tipo: 'GASTO', naturaleza: D, nivel: 2, esDetalle: false, padre: '600', sat: '602' },
  { codigo: '611-001', nombre: 'Sueldos Personal de Ventas', tipo: 'GASTO', naturaleza: D, nivel: 3, esDetalle: true, padre: '610', sat: '602.01' },
  { codigo: '611-002', nombre: 'Comisiones Vendedores', tipo: 'GASTO', naturaleza: D, nivel: 3, esDetalle: true, padre: '610', sat: '602.84' },
  { codigo: '611-003', nombre: 'Publicidad y Marketing', tipo: 'GASTO', naturaleza: D, nivel: 3, esDetalle: true, padre: '610', sat: '602.84' },
  { codigo: '620', nombre: 'GASTOS DE ADMINISTRACION', tipo: 'GASTO', naturaleza: D, nivel: 2, esDetalle: false, padre: '600', sat: '603' },
  { codigo: '621-001', nombre: 'Sueldos Personal Administrativo', tipo: 'GASTO', naturaleza: D, nivel: 3, esDetalle: true, padre: '620', sat: '603.01' },
  { codigo: '621-002', nombre: 'Renta Local', tipo: 'GASTO', naturaleza: D, nivel: 3, esDetalle: true, padre: '620', sat: '603.84' },
  { codigo: '621-003', nombre: 'Servicios (Luz, Agua, Internet)', tipo: 'GASTO', naturaleza: D, nivel: 3, esDetalle: true, padre: '620', sat: '603.84' },
  { codigo: '621-004', nombre: 'Papeleria y Consumibles', tipo: 'GASTO', naturaleza: D, nivel: 3, esDetalle: true, padre: '620', sat: '603.84' },
  { codigo: '621-005', nombre: 'Mantenimiento Equipo', tipo: 'GASTO', naturaleza: D, nivel: 3, esDetalle: true, padre: '620', sat: '603.84' },
  { codigo: '621-006', nombre: 'Cuotas Patronales IMSS e INFONAVIT', tipo: 'GASTO', naturaleza: D, nivel: 3, esDetalle: true, padre: '620', sat: '603.84' },
  { codigo: '630', nombre: 'GASTOS FINANCIEROS', tipo: 'GASTO', naturaleza: D, nivel: 2, esDetalle: false, padre: '600', sat: '701' },
  { codigo: '631-001', nombre: 'Comisiones Bancarias', tipo: 'GASTO', naturaleza: D, nivel: 3, esDetalle: true, padre: '630', sat: '701.10' },
];

/** Papel → cuenta del catálogo base. Las descripciones son las que ve el usuario. */
export const ROLES_CONTABLES: Record<string, { codigo: string; descripcion: string }> = {
  CAJA: { codigo: '111-001', descripcion: 'Caja (cobros y pagos en efectivo)' },
  BANCOS: { codigo: '111-002', descripcion: 'Bancos (tarjeta y transferencia)' },
  CLIENTES: { codigo: '112-001', descripcion: 'Clientes (ventas a crédito)' },
  INVENTARIO: { codigo: '113-001', descripcion: 'Inventario' },
  IVA_ACREDITABLE_PAGADO: { codigo: '114-001', descripcion: 'IVA acreditable pagado' },
  IVA_ACREDITABLE_PENDIENTE: { codigo: '114-002', descripcion: 'IVA acreditable pendiente de pago' },
  PROVEEDORES: { codigo: '211-001', descripcion: 'Proveedores' },
  ACREEDORES: { codigo: '212-001', descripcion: 'Acreedores diversos (otras deducciones de nómina)' },
  IVA_TRASLADADO_COBRADO: { codigo: '213-001', descripcion: 'IVA trasladado cobrado' },
  IVA_TRASLADADO_NO_COBRADO: { codigo: '213-002', descripcion: 'IVA trasladado no cobrado' },
  ISR_RETENIDO: { codigo: '213-003', descripcion: 'ISR retenido por pagar' },
  IMSS_POR_PAGAR: { codigo: '213-004', descripcion: 'IMSS e INFONAVIT por pagar' },
  RESULTADO_EJERCICIO: { codigo: '322-001', descripcion: 'Utilidad del ejercicio (cierre)' },
  VENTAS_16: { codigo: '411-001', descripcion: 'Ventas gravadas al 16%' },
  VENTAS_0: { codigo: '411-004', descripcion: 'Ventas a tasa 0%' },
  DEVOLUCIONES: { codigo: '411-002', descripcion: 'Devoluciones sobre ventas' },
  COSTO_VENTA: { codigo: '511-001', descripcion: 'Costo de venta' },
  MERMA: { codigo: '511-002', descripcion: 'Merma' },
  SUELDOS: { codigo: '621-001', descripcion: 'Sueldos y salarios' },
  CUOTAS_PATRONALES: { codigo: '621-006', descripcion: 'Cuotas patronales IMSS e INFONAVIT' },
};

/** Tarifa mensual del ISR 2026 (Anexo 8 RMF 2026), en pesos. Por confirmar con el contador. */
export const TARIFA_ISR_2026: [number, number, number][] = [
  [0.01, 0, 1.92], [844.6, 16.22, 6.4], [7168.52, 420.95, 10.88], [12598.03, 1011.68, 16.0],
  [14644.65, 1339.14, 17.92], [17533.65, 1856.84, 21.36], [35362.84, 5665.16, 23.52],
  [55736.69, 10457.09, 30.0], [106410.51, 25659.23, 32.0], [141880.67, 37009.69, 34.0],
  [425642.0, 133488.54, 35.0],
];

export async function sembrarContabilidad(prisma: PrismaClient) {
  const ids: Record<string, number> = {};
  for (const c of CATALOGO_BASE) {
    const cuentaPadreId = c.padre ? ids[c.padre] ?? null : null;
    const existente = await prisma.cuentaContable.findUnique({ where: { codigo: c.codigo } });
    const cuenta = existente
      ? await prisma.cuentaContable.update({
          where: { id: existente.id },
          // No se pisa lo que el contador ya capturó.
          data: { codigoSat: existente.codigoSat ?? c.sat, cuentaPadreId: existente.cuentaPadreId ?? cuentaPadreId },
        })
      : await prisma.cuentaContable.create({
          data: {
            codigo: c.codigo, nombre: c.nombre, tipo: c.tipo, naturaleza: c.naturaleza,
            nivel: c.nivel, esDetalle: c.esDetalle, cuentaPadreId, codigoSat: c.sat,
          },
        });
    ids[c.codigo] = cuenta.id;
  }
  for (const [rol, { codigo }] of Object.entries(ROLES_CONTABLES)) {
    const existe = await prisma.cuentaRol.findUnique({ where: { rol } });
    if (!existe) await prisma.cuentaRol.create({ data: { rol, cuentaId: ids[codigo] } });
  }
  for (const t of [
    { codigo: 'DI', nombre: 'Diario', prefijo: 'DI' },
    { codigo: 'IN', nombre: 'Ingresos', prefijo: 'IN' },
    { codigo: 'EG', nombre: 'Egresos', prefijo: 'EG' },
  ]) {
    await prisma.tipoPoliza.upsert({ where: { codigo: t.codigo }, update: {}, create: t });
  }
  if ((await prisma.tarifaIsr.count()) === 0) {
    await prisma.tarifaIsr.createMany({
      data: TARIFA_ISR_2026.map(([limiteInferior, cuotaFija, porcentaje]) => ({ limiteInferior, cuotaFija, porcentaje })),
    });
  }
  return { cuentas: CATALOGO_BASE.length, roles: Object.keys(ROLES_CONTABLES).length };
}
