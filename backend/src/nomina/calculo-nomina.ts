/**
 * Cálculo de la nómina (ADR-013), igual que en el CRM. Todo en centavos.
 *
 * - ISR: el ingreso del periodo se lleva a mensual (× 30.4 / días), se aplica la tarifa
 *   mensual y el resultado se regresa al periodo.
 * - Subsidio para el empleo: un % de la UMA mensual para ingresos hasta el tope, prorrateado
 *   a los días. Sólo baja el ISR: lo que pase del ISR no se paga.
 * - IMSS del trabajador: 2.375 % del SBC más 0.40 % de lo que pase de 3 UMA. Con salario
 *   mínimo la paga el patrón (LSS art. 36).
 * - Costo patronal (IMSS e INFONAVIT): cuota fija 20.40 % de la UMA; sobre el SBC:
 *   excedente 1.10 % arriba de 3 UMA, prestaciones en dinero 0.70 %, gastos médicos de
 *   pensionados 1.05 %, riesgo de trabajo (prima de la empresa), invalidez y vida 1.75 %,
 *   guarderías 1 %, retiro 2 %, cesantía y vejez (tabla 2026 por salario) e INFONAVIT 5 %.
 * La tarifa y los parámetros cambian cada año: el contador debe confirmarlos.
 */

export interface ParametrosNomina {
  uma_diaria: number;
  salario_minimo: number;
  factor_integracion: number;
  prima_riesgo: number;
  cesantia_patronal: number;
  subsidio_porcentaje: number;
  subsidio_tope: number;
}

/** Valores 2026 (UMA desde febrero: DOF 09-01-2026; salario mínimo: DOF 09-12-2025). */
export const PARAMETROS_NOMINA: Record<keyof ParametrosNomina, { predeterminado: number; etiqueta: string }> = {
  uma_diaria: { predeterminado: 117.31, etiqueta: 'UMA diaria ($)' },
  salario_minimo: { predeterminado: 315.04, etiqueta: 'Salario mínimo diario ($)' },
  factor_integracion: { predeterminado: 1.0493, etiqueta: 'Factor de integración del SBC' },
  prima_riesgo: { predeterminado: 0.54355, etiqueta: 'Prima de riesgo de trabajo (%)' },
  cesantia_patronal: { predeterminado: 0, etiqueta: 'Cesantía y vejez patronal (%); 0 = tabla 2026 por salario' },
  subsidio_porcentaje: { predeterminado: 15.02, etiqueta: 'Subsidio para el empleo (% de la UMA mensual)' },
  subsidio_tope: { predeterminado: 11492.66, etiqueta: 'Tope de ingreso mensual para el subsidio ($)' },
};

/** Renglón de la tarifa mensual, en pesos. */
export interface RenglonIsr {
  limiteInferior: number;
  cuotaFija: number;
  porcentaje: number;
}

export interface LineaCalculada {
  sueldo: number;
  isr: number;
  subsidio: number;
  imss: number;
  neto: number;
  costoPatronal: number;
}

const r = Math.round;

/** ISR (centavos) de `gravable` centavos ganados en `dias` días. */
export function isr(gravable: number, dias: number, tarifa: RenglonIsr[]): number {
  if (gravable <= 0 || dias <= 0) return 0;
  const mensual = (gravable * 30.4) / dias;
  const renglon = [...tarifa].sort((a, b) => b.limiteInferior - a.limiteInferior).find((t) => r(t.limiteInferior * 100) <= r(mensual));
  if (!renglon) return 0;
  const impuesto = r(renglon.cuotaFija * 100) + (mensual - r(renglon.limiteInferior * 100)) * (renglon.porcentaje / 100);
  return Math.max(0, r((impuesto * dias) / 30.4));
}

export function subsidio(gravable: number, dias: number, prm: ParametrosNomina): number {
  if (gravable <= 0 || dias <= 0) return 0;
  const mensual = (gravable * 30.4) / dias;
  if (mensual > prm.subsidio_tope * 100) return 0;
  const subsidioMensual = (prm.uma_diaria * 100 * 30.4 * prm.subsidio_porcentaje) / 100;
  return r((subsidioMensual * dias) / 30.4);
}

/** Cuota del trabajador al IMSS por `dias` días con salario diario en centavos. */
export function imssObrero(salarioDiario: number, dias: number, prm: ParametrosNomina): number {
  const uma = prm.uma_diaria * 100;
  const sbc = salarioDiario * prm.factor_integracion;
  return r((sbc * 0.02375 + Math.max(0, sbc - 3 * uma) * 0.004) * dias);
}

/** Tasa patronal de cesantía y vejez (%) por rango de salario en UMA (escalón 2026). */
export function tasaCesantia(sbc: number, prm: ParametrosNomina): number {
  if (prm.cesantia_patronal > 0) return prm.cesantia_patronal;
  if (sbc <= prm.salario_minimo * 100) return 3.15;
  const enUma = sbc / Math.max(1, prm.uma_diaria * 100);
  for (const [hasta, tasa] of [[1.5, 3.676], [2.0, 4.851], [2.5, 5.556], [3.0, 6.026], [3.5, 6.361], [4.0, 6.613]]) {
    if (enUma <= hasta + 0.00999) return tasa;
  }
  return 7.513;
}

export function costoPatronal(salarioDiario: number, dias: number, prm: ParametrosNomina): number {
  if (dias <= 0) return 0;
  const uma = prm.uma_diaria * 100;
  const sbc = salarioDiario * prm.factor_integracion;
  const tasa = 0.007 + 0.0105 + 0.0175 + 0.01 + 0.02 + 0.05 + prm.prima_riesgo / 100 + tasaCesantia(sbc, prm) / 100;
  const diario = uma * 0.204 + Math.max(0, sbc - 3 * uma) * 0.011 + sbc * tasa;
  return r(diario * dias);
}

/** Una línea de nómina: salario diario, bono y otras deducciones en centavos. */
export function calcularLinea(
  entrada: { salarioDiario: number; dias: number; bono: number; otrasDeducciones: number },
  prm: ParametrosNomina,
  tarifa: RenglonIsr[],
): LineaCalculada {
  const sueldo = r(entrada.salarioDiario * entrada.dias);
  const gravable = sueldo + entrada.bono;
  const impuesto = isr(gravable, entrada.dias, tarifa);
  const sub = Math.min(impuesto, subsidio(gravable, entrada.dias, prm));
  const cuotaObrera = imssObrero(entrada.salarioDiario, entrada.dias, prm);
  // LSS art. 36: con salario mínimo, la cuota del trabajador la paga el patrón.
  const conMinimo = entrada.salarioDiario <= Math.round(prm.salario_minimo * 100);
  const imss = conMinimo ? 0 : cuotaObrera;
  return {
    sueldo,
    isr: impuesto,
    subsidio: sub,
    imss,
    neto: gravable - (impuesto - sub) - imss - entrada.otrasDeducciones,
    costoPatronal: costoPatronal(entrada.salarioDiario, entrada.dias, prm) + (conMinimo ? cuotaObrera : 0),
  };
}
