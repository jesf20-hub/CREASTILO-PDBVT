/**
 * Equipo de la caja (ADR-014): impresora de tickets, cajón de dinero y báscula.
 *
 * Cada caja (cada PC) guarda su propio equipo en localStorage: qué impresora, el ancho
 * del papel, si imprime sola y dónde está la báscula. En la app de escritorio se usa el
 * puente de Electron (impresión sin diálogo, cajón por la impresora, puerto serie).
 * En el navegador: la impresión abre el diálogo, el cajón no se puede abrir y la báscula
 * sólo funciona en modo simulador.
 */
import { parsePeso, simularBascula, type Lectura } from './bascula';

export interface EquipoCaja {
  impresora: string;          // '' = la predeterminada de Windows
  anchoMm: 58 | 80;
  impresionAuto: boolean;     // imprimir el ticket al cobrar
  impresoraCajon: string;     // '' = la misma de tickets
  bascula: { modo: 'off' | 'serial' | 'simulador'; puerto: string; baudios: number; comando: '' | 'P' | 'W' | 'ENQ' };
}

const CLAVE = 'erp.caja';

export const EQUIPO_INICIAL: EquipoCaja = {
  impresora: '',
  anchoMm: 80,
  impresionAuto: false,
  impresoraCajon: '',
  bascula: { modo: 'off', puerto: '', baudios: 9600, comando: 'P' },
};

export function leerEquipo(): EquipoCaja {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) || '{}');
    return { ...EQUIPO_INICIAL, ...g, bascula: { ...EQUIPO_INICIAL.bascula, ...(g?.bascula || {}) } };
  } catch {
    return { ...EQUIPO_INICIAL, bascula: { ...EQUIPO_INICIAL.bascula } };
  }
}

export function guardarEquipo(e: EquipoCaja) {
  localStorage.setItem(CLAVE, JSON.stringify(e));
}

interface PuenteHardware {
  impresoras(): Promise<{ nombre: string; descripcion: string; predeterminada: boolean }[]>;
  imprimir(o: { html: string; impresora?: string; copias?: number; esperaMs?: number }): Promise<{ ok: boolean }>;
  abrirCajon(impresora?: string): Promise<{ ok: boolean; impresora: string }>;
  puertos(): Promise<string[]>;
  basculaIniciar(o: { puerto: string; baudios: number; comando: string }): Promise<{ ok: boolean }>;
  basculaDetener(): Promise<{ ok: boolean }>;
  onBascula(cb: (d: { linea?: string; estado?: string; error?: string }) => void): () => void;
}

function puente(): PuenteHardware | null {
  return ((window as any).electronAPI?.hardware as PuenteHardware) ?? null;
}

export const esEscritorio = () => !!puente();

export async function impresoras() {
  return (await puente()?.impresoras()) ?? [];
}

export async function puertos() {
  return (await puente()?.puertos()) ?? [];
}

/** Imprime un HTML completo. En escritorio, sin diálogo; en el navegador, con el diálogo. */
export async function imprimir(html: string, o: { impresora?: string; copias?: number; esperaMs?: number } = {}) {
  const p = puente();
  if (p) {
    await p.imprimir({ html, impresora: o.impresora ?? leerEquipo().impresora, copias: o.copias ?? 1, esperaMs: o.esperaMs });
    return;
  }
  const f = document.createElement('iframe');
  f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  await new Promise<void>((resolve) => {
    f.onload = () => {
      setTimeout(() => {
        try { f.contentWindow?.focus(); f.contentWindow?.print(); } finally {
          setTimeout(() => { f.remove(); resolve(); }, 1000);
        }
      }, o.esperaMs ?? 300);
    };
    f.srcdoc = html;
  });
}

/** Abre el cajón de dinero (pulso por la impresora). Sólo en la app de escritorio. */
export async function abrirCajon() {
  const p = puente();
  if (!p) throw new Error('El cajón sólo se abre desde la app de escritorio de la caja');
  const e = leerEquipo();
  return p.abrirCajon(e.impresoraCajon || e.impresora || undefined);
}

export type EstadoBascula = 'apagada' | 'conectando' | 'conectada' | 'desconectada' | 'simulador';

/**
 * Escucha la báscula configurada. `onLectura` recibe cada peso; `onEstado` los cambios
 * de conexión. Devuelve la función para dejar de escuchar. `simulado` es el peso que
 * marca el simulador.
 */
export function escucharBascula(
  onLectura: (l: Lectura) => void,
  onEstado: (estado: EstadoBascula, error?: string) => void,
  simulado = 1.25,
): () => void {
  const { bascula } = leerEquipo();
  if (bascula.modo === 'simulador') {
    onEstado('simulador');
    return simularBascula(simulado, onLectura);
  }
  const p = puente();
  if (bascula.modo !== 'serial' || !p || !bascula.puerto) {
    onEstado('apagada');
    return () => {};
  }
  onEstado('conectando');
  const quitar = p.onBascula((d) => {
    if (d.estado) onEstado(d.estado === 'conectada' ? 'conectada' : 'desconectada', d.error);
    if (d.linea) {
      const l = parsePeso(d.linea);
      if (l) onLectura(l);
    }
  });
  p.basculaIniciar({ puerto: bascula.puerto, baudios: bascula.baudios, comando: bascula.comando })
    .catch((err) => onEstado('desconectada', String(err?.message || err)));
  return () => { quitar(); p.basculaDetener().catch(() => {}); };
}
