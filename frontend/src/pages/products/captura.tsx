import { useEffect, useRef, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { resurtidoApi } from '@/services/api';

// Lo que comparten la pantalla Resurtido y la ficha: celdas que se guardan solas (ADR-018).

export interface Proveedor { proveedorId: number; razonSocial: string; preferido: boolean; costo: number }
export interface Minimos { puntoReorden: number; existenciaMaxima: number }
export interface MinimosAlmacen extends Minimos { almacenId: number; nombre: string; existencia: number; soloLectura: boolean }

export const AYUDA = 'Entre tus preferidos se le pide al más barato; si no marcas ninguno, al más barato de todos. '
  + 'Si a uno le falta el costo, se prefiere a otro que sí lo tenga (entre tus preferidos, si marcaste alguno). '
  + 'El costo va sin IVA y por la unidad de medida del producto. '
  + 'Si dejas «Llenar hasta» vacío o en 0, se llena hasta el doble de «Pedir cuando baje a».';
export const SOLO_SERVIDOR = 'Esta sucursal tiene su propio servidor: aquí sus mínimos sólo se consultan; se capturan en la tienda.';
export const SIN_PERMISO = 'No tienes permiso para cambiar estos datos; sólo puedes verlos.';

export const cantidad = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 4 });

export function errorDe(e: any): string {
  const r = e?.response?.data;
  return r?.errors?.join('. ') || r?.message || 'No se pudo conectar con el servidor';
}

/** El número escrito, o por qué no sirve. Vacío es 0. */
export function leer(texto: string): number | string {
  const t = texto.trim();
  if (!t) return 0;
  if (/^-\s*[\d.]/.test(t)) return 'No puede ser negativo';
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(t)) return 'Escribe un número, sin comas ni signos';
  if ((t.split('.')[1]?.length ?? 0) > 4) return 'Usa hasta 4 decimales';
  return Number(t) > 9_999_999 ? 'No puede ser mayor que 9,999,999' : Number(t);
}

type Textos<K extends string> = Partial<Record<K, string>>;

/**
 * Celdas que se guardan al salir o con Enter. Los guardados van en fila, así que dos celdas
 * seguidas no se pisan, y lo que no se pudo guardar se queda escrito para volver a mandarse.
 */
export function useCeldas<K extends string>(
  guardados: Record<K, number>,
  enviar: (valores: Record<K, number>) => Promise<unknown>,
  /** Cómo se llama cada celda, para avisar de ella cuando ya no está a la vista. */
  nombrar: (campo: K) => string,
) {
  const [borrador, setBorrador] = useState<Textos<K>>({});
  const [errores, setErrores] = useState<Textos<K>>({});
  const fallos = useRef<Textos<K>>({});
  const nombres = useRef(nombrar);
  nombres.current = nombrar;
  const escrito = useRef<Textos<K>>({});
  /** Lo que la persona ya dejó: lo que todavía está tecleando no se manda. */
  const listo = useRef<Textos<K>>({});
  const actual = useRef(guardados);
  const fila = useRef(Promise.resolve());

  const firma = Object.values(guardados).join('|');
  useEffect(() => { actual.current = guardados; }, [firma]);

  const enFila = (tarea: () => Promise<void>) => { fila.current = fila.current.then(tarea); };

  const marcar = (nuevos: Textos<K>) => {
    fallos.current = nuevos;
    setErrores(nuevos);
  };

  // Si la tabla se va con algo sin guardar, se avisa; después de lo que todavía esté en la fila
  useEffect(() => () => {
    enFila(async () => {
      for (const [campo, mensaje] of Object.entries(fallos.current) as [K, string | undefined][]) {
        if (mensaje) toast.error(`No se guardó ${nombres.current(campo)}: ${mensaje}`);
      }
    });
  }, []);

  const soltar = (campo: K) => {
    delete escrito.current[campo];
    delete listo.current[campo];
    setBorrador({ ...escrito.current });
  };

  const escribir = (campo: K, texto: string) => {
    escrito.current[campo] = texto;
    delete listo.current[campo];
    setBorrador({ ...escrito.current });
    marcar({ ...fallos.current, [campo]: undefined });
  };

  const cancelar = (campo: K) => {
    soltar(campo);
    marcar({ ...fallos.current, [campo]: undefined });
  };

  /** `alSalir`: lo que ya se mandó con Enter no se repite al dejar la celda. */
  const guardar = (campo: K, alSalir = false) => {
    if (escrito.current[campo] === undefined || (alSalir && listo.current[campo] === escrito.current[campo])) return;
    listo.current[campo] = escrito.current[campo];
    enFila(async () => {
      const valores: Record<K, number> = { ...actual.current };
      const malos: Textos<K> = {};
      const enviados: [K, string][] = [];
      for (const [c, texto] of Object.entries(listo.current) as [K, string][]) {
        const leido = leer(texto);
        if (typeof leido === 'string') malos[c] = leido;
        else {
          valores[c] = leido as Record<K, number>[K];
          enviados.push([c, texto]);
        }
      }
      const limpiar = () => enviados.forEach(([c, texto]) => { if (listo.current[c] === texto) soltar(c); });
      try {
        if (enviados.some(([c]) => valores[c] !== actual.current[c])) {
          await enviar(valores);
          actual.current = valores;
        }
        limpiar();
        marcar(malos);
      } catch (e) {
        // Todo lo que iba en el envío sigue sin guardar, salvo lo que ya se está reescribiendo
        const sinGuardar = enviados.filter(([c, texto]) => listo.current[c] === texto && valores[c] !== actual.current[c]);
        marcar({ ...malos, ...Object.fromEntries(sinGuardar.map(([c]) => [c, errorDe(e)])) });
      }
    });
  };

  return { guardados, borrador, errores, escribir, cancelar, guardar, enFila };
}

export function CeldaCantidad<K extends string>({ celdas, campo, etiqueta, vacio, enfocar, inactiva }: {
  celdas: ReturnType<typeof useCeldas<K>>;
  campo: K;
  etiqueta: string;
  vacio: string;
  enfocar?: boolean;
  inactiva?: boolean;
}) {
  const error = celdas.errores[campo];
  const guardado = celdas.guardados[campo];
  return (
    <>
      <input
        type="text"
        inputMode="decimal"
        autoFocus={enfocar}
        disabled={inactiva}
        aria-label={etiqueta}
        aria-invalid={!!error}
        placeholder={vacio}
        value={celdas.borrador[campo] ?? (guardado ? String(guardado) : '')}
        onChange={(e) => celdas.escribir(campo, e.target.value)}
        onBlur={() => celdas.guardar(campo, true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); celdas.guardar(campo); }
          if (e.key === 'Escape') { e.preventDefault(); celdas.cancelar(campo); }
        }}
        className={`input-field w-28 max-w-full py-1 text-right ${error ? 'border-red-500 dark:border-red-500' : ''}`}
      />
      {error && <p role="alert" className="mt-1 max-w-48 text-xs text-red-700 dark:text-red-300">{error}</p>}
    </>
  );
}

interface Parche {
  proveedores?: (antes: Proveedor[]) => Proveedor[];
  minimos?: Partial<Minimos & { existencia: number }> & { almacenId: number };
}

/** Cambia sólo ese producto en lo ya consultado: la lista no se vuelve a pedir y nada se mueve de lugar. */
function parchar(qc: QueryClient, productoId: number, { proveedores, minimos }: Parche) {
  const { almacenId, ...cifras } = minimos ?? { almacenId: undefined };
  for (const [llave] of qc.getQueriesData({ queryKey: ['resurtido', 'lista'] })) {
    qc.setQueryData<any>(llave, (lista: any) => lista && {
      ...lista,
      data: lista.data.map((f: any) => (f.productoId !== productoId ? f : {
        ...f,
        ...(proveedores && { proveedores: proveedores(f.proveedores) }),
        ...(llave[2] === almacenId && cifras),
      })),
    });
  }
  qc.setQueryData<any>(['resurtido', 'detalle', productoId], (d: any) => d && {
    proveedores: proveedores ? proveedores(d.proveedores) : d.proveedores,
    almacenes: d.almacenes.map((a: any) => (a.almacenId === almacenId ? { ...a, ...cifras } : a)),
  });
}

/** La última consulta pedida de cada producto: las respuestas de las anteriores ya no valen. */
const consultas = new WeakMap<QueryClient, Map<number, number>>();

/**
 * Después de guardar: pone lo enviado y vuelve a consultar el producto, porque la API sólo
 * devuelve ids y los proveedores cambian de orden.
 */
export function useActualizar(productoId: number) {
  const qc = useQueryClient();
  return async (parche: Parche) => {
    parchar(qc, productoId, parche);
    // Una consulta que venía en camino trae datos de antes de guardar: se vuelve a pedir. Hay que
    // cancelarla aparte porque `refetchQueries` no cancela una primera carga.
    for (const { queryKey, state } of qc.getQueryCache().findAll({ queryKey: ['resurtido'] })) {
      if (state.fetchStatus !== 'fetching') continue;
      const esa = { queryKey, exact: true };
      void qc.cancelQueries(esa).then(() => qc.refetchQueries(esa));
    }
    const turnos = consultas.get(qc) ?? new Map<number, number>();
    consultas.set(qc, turnos);
    const turno = (turnos.get(productoId) ?? 0) + 1;
    turnos.set(productoId, turno);
    try {
      const { data } = await resurtidoApi.detalle(productoId);
      if (turnos.get(productoId) !== turno) return;
      // La última respuesta trae todo: también lo de las consultas que se descartaron
      parchar(qc, productoId, { proveedores: () => data.proveedores });
      for (const { almacenId, existencia, puntoReorden, existenciaMaxima } of data.almacenes as MinimosAlmacen[]) {
        parchar(qc, productoId, { minimos: { almacenId, existencia, puntoReorden, existenciaMaxima } });
      }
    } catch {
      if (turnos.get(productoId) !== turno) return; // la pantalla la pone al día la más nueva
      toast.error('Se guardó, pero no se pudo actualizar la pantalla. Vuelve a cargarla.');
    }
  };
}

const etiqueta = 'mb-1 block text-xs text-gray-500 dark:text-gray-400 xl:hidden';

/** Las dos celdas «Pedir cuando baje a» y «Llenar hasta» de un producto en un almacén. */
export function CeldasMinimos({ productoId, almacenId, valores, editable, sufijo }: {
  productoId: number;
  almacenId: number;
  valores: Minimos;
  editable: boolean;
  sufijo: string;
}) {
  const actualizar = useActualizar(productoId);
  const celdas = useCeldas<keyof Minimos>(
    { puntoReorden: valores.puntoReorden, existenciaMaxima: valores.existenciaMaxima },
    async (nuevos) => {
      await resurtidoApi.guardarMinimos(productoId, almacenId, nuevos);
      await actualizar({ minimos: { almacenId, ...nuevos } });
    },
    (campo) => `«${campo === 'puntoReorden' ? 'Pedir cuando baje a' : 'Llenar hasta'}» ${sufijo}`,
  );
  // Datos de antes de esta pantalla: hoy no se puede guardar así, y los agentes lo ignoran
  const topeInutil = valores.existenciaMaxima > 0 && valores.existenciaMaxima < valores.puntoReorden;
  const falta = !valores.puntoReorden && <span className="badge-warning mt-1">Falta</span>;
  return (
    <>
      <td className="block py-1 align-top xl:table-cell xl:px-3 xl:py-3">
        <span aria-hidden="true" className={etiqueta}>Pedir cuando baje a</span>
        {editable
          ? <CeldaCantidad celdas={celdas} campo="puntoReorden" etiqueta={`Pedir cuando baje a ${sufijo}`} vacio="" />
          : !!valores.puntoReorden && cantidad(valores.puntoReorden)}
        {falta && <div>{falta}</div>}
      </td>
      <td className="block py-1 align-top xl:table-cell xl:px-3 xl:py-3">
        <span aria-hidden="true" className={etiqueta}>Llenar hasta</span>
        {editable
          ? <CeldaCantidad celdas={celdas} campo="existenciaMaxima" etiqueta={`Llenar hasta ${sufijo}`} vacio="El doble" />
          : valores.existenciaMaxima ? cantidad(valores.existenciaMaxima) : 'El doble'}
        {topeInutil && (
          <p className="mt-1 max-w-48 text-xs text-yellow-800 dark:text-yellow-300">
            Es menor que «Pedir cuando baje a»: se llenará al doble ({cantidad(2 * valores.puntoReorden)}).
          </p>
        )}
      </td>
    </>
  );
}
