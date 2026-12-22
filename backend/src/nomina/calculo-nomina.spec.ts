import { PARAMETROS_NOMINA, ParametrosNomina, calcularLinea, isr, subsidio, tasaCesantia } from './calculo-nomina';
import { TARIFA_ISR_2026 } from '../../prisma/catalogo-contable';

const prm = Object.fromEntries(Object.entries(PARAMETROS_NOMINA).map(([k, v]) => [k, v.predeterminado])) as unknown as ParametrosNomina;
const tarifa = TARIFA_ISR_2026.map(([limiteInferior, cuotaFija, porcentaje]) => ({ limiteInferior, cuotaFija, porcentaje }));

// Cifras calculadas a mano con la tarifa mensual 2026 y los parámetros por defecto.
describe('cálculo de nómina', () => {
  it('semana de $500 diarios: ISR sin subsidio, IMSS con excedente y costo patronal', () => {
    // Mensual: 3,500 × 30.4 / 7 = 15,200 → renglón 14,644.65 (1,339.14 + 17.92 %)
    // ISR mensual 1,438.66 → semana × 7 / 30.4 = 331.27. Pasa del tope: sin subsidio.
    // SBC 524.65; excedente sobre 3 UMA (351.93) = 172.72
    // IMSS: (524.65 × 2.375 % + 172.72 × 0.40 %) × 7 = 92.06
    const l = calcularLinea({ salarioDiario: 50000, dias: 7, bono: 0, otrasDeducciones: 0 }, prm, tarifa);
    expect(l.sueldo).toBe(350000);
    expect(l.isr).toBe(33127);
    expect(l.subsidio).toBe(0);
    expect(l.imss).toBe(9206);
    expect(l.neto).toBe(350000 - 33127 - 9206);
    // Cuota fija 23.93 + excedente 1.90 + SBC × 19.55655 % (cesantía 7.513 %, más de 4 UMA) = 128.43 diarios
    expect(l.costoPatronal).toBe(89904);
  });

  it('salario mínimo: el subsidio baja el ISR y el patrón paga la cuota del trabajador', () => {
    // Mensual 9,577.22 → renglón 7,168.52 (420.95 + 10.88 %): ISR de la semana 157.27
    // Subsidio: 15.02 % de la UMA mensual (117.31 × 30.4) prorrateado a 7 días = 123.34
    const l = calcularLinea({ salarioDiario: 31504, dias: 7, bono: 0, otrasDeducciones: 0 }, prm, tarifa);
    expect(l.isr).toBe(15727);
    expect(l.subsidio).toBe(12334);
    expect(l.imss).toBe(0);
    expect(l.neto).toBe(220528 - (15727 - 12334));
  });

  it('el subsidio nunca pasa del ISR y no se paga de más', () => {
    // Medio tiempo, $150 diarios: ISR mensual 254.01 y subsidio mensual 535.65.
    const l = calcularLinea({ salarioDiario: 15000, dias: 7, bono: 0, otrasDeducciones: 0 }, prm, tarifa);
    expect(subsidio(105000, 7, prm)).toBeGreaterThan(l.isr);
    expect(l.isr).toBe(5849);
    expect(l.subsidio).toBe(l.isr);
    expect(l.neto).toBe(105000);
  });

  it('sin días no hay impuesto ni cuotas', () => {
    const l = calcularLinea({ salarioDiario: 50000, dias: 0, bono: 0, otrasDeducciones: 0 }, prm, tarifa);
    expect(l).toEqual({ sueldo: 0, isr: 0, subsidio: 0, imss: 0, neto: 0, costoPatronal: 0 });
    expect(isr(100000, 0, tarifa)).toBe(0);
  });

  it('el bono es gravable y las otras deducciones bajan el neto', () => {
    const sin = calcularLinea({ salarioDiario: 50000, dias: 7, bono: 0, otrasDeducciones: 0 }, prm, tarifa);
    const con = calcularLinea({ salarioDiario: 50000, dias: 7, bono: 50000, otrasDeducciones: 10000 }, prm, tarifa);
    expect(con.isr).toBeGreaterThan(sin.isr);
    expect(con.imss).toBe(sin.imss);
    expect(con.neto).toBe(350000 + 50000 - con.isr - con.imss - 10000);
  });

  it('cesantía y vejez patronal sube con el salario, y un valor capturado manda', () => {
    expect(tasaCesantia(31504, prm)).toBe(3.15);
    // El salario mínimo ya son 2.7 UMA: los rangos de 1.5 a 2.5 UMA no se alcanzan.
    expect(tasaCesantia(11731 * 2.8, prm)).toBe(6.026);
    expect(tasaCesantia(11731 * 3.2, prm)).toBe(6.361);
    expect(tasaCesantia(11731 * 5, prm)).toBe(7.513);
    expect(tasaCesantia(11731 * 5, { ...prm, cesantia_patronal: 4 })).toBe(4);
  });
});
