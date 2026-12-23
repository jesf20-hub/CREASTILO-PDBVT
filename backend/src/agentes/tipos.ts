import { Prisma } from '@prisma/client';

// Contrato de los agentes por departamento (ADR-017).

export type Departamento = 'VENTAS' | 'ALMACEN' | 'COMPRAS' | 'FINANZAS' | 'DIRECCION';
export type OrigenDecision = 'IA' | 'REGLAS';
export type Dictamen = 'FAVORABLE' | 'CON_RESERVA' | 'DESFAVORABLE';
export interface Contexto { flujoId: number; sucursalId: number; almacenId: number; usuarioId: number; parametros: Record<string, number> }
export interface Decision<D> { datos: D; explicacion: string; origen: OrigenDecision }
export interface Resultado { resumen: string; salida: Record<string, unknown>; siguiente?: { destino: Departamento; entrada: Record<string, unknown> } }
export interface Agente<E = any, H = any, D = any> {
  readonly departamento: Departamento;
  reunir(entrada: E, ctx: Contexto): Promise<H>;
  decidir(hechos: H, ctx: Contexto): Promise<Decision<D>>;
  aplicar(tx: Prisma.TransactionClient, hechos: H, decision: Decision<D>, ctx: Contexto): Promise<Resultado>;
}
