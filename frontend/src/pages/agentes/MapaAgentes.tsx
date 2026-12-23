import { Fragment } from 'react';
import { ArrowDown } from 'lucide-react';

// El mapa de los agentes por departamento (ADR-017).

export interface Nodo {
  clave: string;
  nombre: string;
  tieneAgente: boolean;
  activo: boolean;
  parametros: Record<string, number>;
  pendientes: number;
  trabajando: boolean;
  errores: number;
  ultimaAccion: { accion: string; explicacion: string; origen: string; createdAt: string } | null;
}

export interface Conexion {
  origen: string;
  destino: string;
  activa: boolean;
}

interface Props {
  nodos: Nodo[];
  conexiones: Conexion[];
  porAutorizar: number;
  seleccionado: string;
  onSeleccionar: (clave: string) => void;
}

/** El estado de un nodo en palabras, con su color de apoyo. */
export function estadoDe(n: Nodo): { texto: string; clase: string } {
  if (n.clave === 'DIRECCION') return { texto: 'Autoriza una persona', clase: 'badge-info' };
  if (!n.tieneAgente) return { texto: 'Sin agente todavía', clase: 'badge-gray' };
  if (n.errores > 0) return { texto: n.activo ? 'Con error' : 'En pausa, con error', clase: 'badge-danger' };
  if (!n.activo) return { texto: 'En pausa', clase: 'badge-gray' };
  if (n.trabajando) return { texto: 'Trabajando', clase: 'badge-info' };
  return { texto: 'Activo', clase: 'badge-success' };
}

// Con pantalla grande: Dirección arriba y los demás en una fila. La x va en % y la y en px.
const ALTO = 288;
const ANCHO_NODO = 21;
const ARRIBA = { x: 50, y: 8, alto: 96 };
const FILA = { y: 176, alto: 104 };
const COLUMNA: Record<string, number> = { VENTAS: 12.5, ALMACEN: 37.5, COMPRAS: 62.5, FINANZAS: 87.5 };
// Clases completas para que Tailwind las encuentre
const LUGAR: Record<string, string> = {
  VENTAS: 'lg:left-[2%] lg:top-[176px] lg:h-[104px]',
  ALMACEN: 'lg:left-[27%] lg:top-[176px] lg:h-[104px]',
  COMPRAS: 'lg:left-[52%] lg:top-[176px] lg:h-[104px]',
  FINANZAS: 'lg:left-[77%] lg:top-[176px] lg:h-[104px]',
  DIRECCION: 'lg:left-[39.5%] lg:top-[8px] lg:h-[96px]',
};

function extremos({ origen, destino }: Conexion) {
  const medio = FILA.y + FILA.alto / 2;
  if (destino === 'DIRECCION' && origen in COLUMNA) {
    return { x1: COLUMNA[origen], y1: FILA.y, x2: ARRIBA.x, y2: ARRIBA.y + ARRIBA.alto };
  }
  if (!(origen in COLUMNA) || !(destino in COLUMNA)) return null;
  const sentido = COLUMNA[destino] > COLUMNA[origen] ? 1 : -1;
  return {
    x1: COLUMNA[origen] + (sentido * ANCHO_NODO) / 2,
    y1: medio,
    x2: COLUMNA[destino] - (sentido * ANCHO_NODO) / 2,
    y2: medio,
  };
}

export default function MapaAgentes({ nodos, conexiones, porAutorizar, seleccionado, onSeleccionar }: Props) {
  const activas = conexiones.filter((c) => c.activa);
  return (
    <div className="relative flex flex-col items-stretch gap-2 lg:block" style={{ minHeight: ALTO }}>
      <svg aria-hidden="true" className="hidden lg:block absolute inset-x-0 top-0 w-full text-gray-400 dark:text-gray-500" height={ALTO}>
        <defs>
          <marker id="flecha" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0L10 5L0 10z" fill="currentColor" />
          </marker>
        </defs>
        {activas.map((c) => {
          const e = extremos(c);
          return e && (
            <line
              key={`${c.origen}-${c.destino}`}
              data-conexion={`${c.origen}-${c.destino}`}
              x1={`${e.x1}%`} y1={e.y1} x2={`${e.x2}%`} y2={e.y2}
              stroke="currentColor" strokeWidth="2" markerEnd="url(#flecha)"
            />
          );
        })}
      </svg>

      {nodos.map((n, i) => {
        const estado = estadoDe(n);
        const detalle = n.clave === 'DIRECCION'
          ? `${porAutorizar} por autorizar`
          : [n.pendientes > 0 && `${n.pendientes} en espera`, n.errores > 0 && `${n.errores} con error`].filter(Boolean).join(', ');
        const elegido = n.clave === seleccionado;
        const sigue = nodos[i + 1];
        return (
          <Fragment key={n.clave}>
            <button
              type="button"
              aria-pressed={elegido}
              aria-label={[n.nombre, estado.texto, detalle].filter(Boolean).join(', ')}
              onClick={() => onSeleccionar(n.clave)}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl border-2 px-2 py-3 text-center transition-colors lg:absolute lg:w-[21%] ${LUGAR[n.clave] ?? ''} ${
                elegido
                  ? 'border-primary-600 bg-primary-50 dark:bg-gray-700'
                  : 'border-gray-200 bg-white hover:border-primary-300 dark:border-gray-600 dark:bg-gray-800'
              } ${n.tieneAgente || n.clave === 'DIRECCION' ? '' : 'border-dashed'}`}
            >
              <span className="font-semibold text-gray-900 dark:text-white">{n.nombre}</span>
              <span className={`${estado.clase} text-center leading-tight`}>{estado.texto}</span>
              {detalle && <span className="text-xs font-medium text-gray-600 dark:text-gray-300">{detalle}</span>}
            </button>
            {/* En columna no hay líneas: una flecha entre los que están conectados */}
            {sigue && activas.some((c) => c.origen === n.clave && c.destino === sigue.clave) && (
              <ArrowDown aria-hidden="true" className="w-4 h-4 self-center text-gray-400 lg:hidden" />
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
