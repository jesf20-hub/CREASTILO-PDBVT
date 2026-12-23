import { Prisma } from '@prisma/client';

// Contrato de los agentes por departamento (ADR-017).

export type Departamento = 'VENTAS' | 'ALMACEN' | 'COMPRAS' | 'FINANZAS' | 'DIRECCION';
// Los usuarios de sistema con los que firman (prisma/seed-agentes.ts)
export const USUARIO_ALMACEN = 'agente-almacen';
export const USUARIO_COMPRAS = 'agente-compras';

export type OrigenDecision = 'IA' | 'REGLAS';
export type Dictamen = 'FAVORABLE' | 'CON_RESERVA' | 'DESFAVORABLE';
export interface Contexto { flujoId: number; sucursalId: number; almacenId: number; usuarioId: number; parametros: Record<string, number> }
export interface Decision<D> { datos: D; explicacion: string; origen: OrigenDecision }
export interface Resultado {
  resumen: string;
  salida: Record<string, unknown>;
  siguiente?: { destino: Departamento; entrada: Record<string, unknown> };
  /** Reemplaza la de la decisión cuando ésta ya no se aplicó. */
  explicacion?: string;
}
export interface Agente<E = any, H = any, D = any> {
  readonly departamento: Departamento;
  reunir(entrada: E, ctx: Contexto): Promise<H>;
  decidir(hechos: H, ctx: Contexto): Promise<Decision<D>>;
  aplicar(tx: Prisma.TransactionClient, hechos: H, decision: Decision<D>, ctx: Contexto): Promise<Resultado>;
}
