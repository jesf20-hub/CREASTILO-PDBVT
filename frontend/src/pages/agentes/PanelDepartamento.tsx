import { useState } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { agentesApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { hasPermiso } from '@/components/layout/Sidebar';
import { estadoDe, type Nodo } from './MapaAgentes';

// El panel de un departamento: encender, ajustar y ver qué hizo su agente (ADR-017).

export const fechaHora = (iso: string) => new Date(iso).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });

export function mensajeError(e: any): string {
  const m = e?.response?.data?.message;
  return (Array.isArray(m) ? m.join('. ') : m) || 'No se pudo conectar con el servidor';
}

/** Después de cualquier cambio, haya salido bien o mal. */
export const refrescar = (qc: QueryClient) => Promise.all([
  qc.invalidateQueries({ queryKey: ['agentes'] }),
  qc.invalidateQueries({ queryKey: ['purchase-orders'] }),
]);

export function ErrorConsulta({ error, hayDatos, onReintentar }: { error: unknown; hayDatos: boolean; onReintentar: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-700 dark:text-red-300">
      <span>{hayDatos ? 'No se pudo actualizar: ' : ''}{mensajeError(error)}</span>
      <button type="button" onClick={onReintentar} className="btn-secondary text-xs py-1 px-2">Volver a intentar</button>
    </div>
  );
}

export interface Producto { productoId: number; descripcion: string }

/** Lo que Compras no pudo pedir, y qué le falta a cada producto. */
export function NoPedidos({ sinProveedor = [], sinCosto = [] }: { sinProveedor?: Producto[]; sinCosto?: Producto[] }) {
  const user = useAuthStore((s) => s.user);
  const puedeVer = hasPermiso(user, 'products.read');
  const grupos = [
    { titulo: 'No se pidieron por no tener proveedor', ayuda: 'Captúralo en Resurtido.', productos: sinProveedor },
    { titulo: 'No se pidieron por no tener costo', ayuda: 'Captura su costo en Resurtido.', productos: sinCosto },
  ];
  return (
    <>
      {grupos.filter((g) => g.productos.length > 0).map((g) => (
        <div key={g.titulo} className="text-sm">
          <p className="font-medium">{g.titulo}:</p>
          <ul className="list-disc pl-5 break-words">
            {g.productos.map((p) => (
              <li key={p.productoId}>
                {puedeVer
                  ? <Link to={`/products/resurtido?${new URLSearchParams({ q: p.descripcion })}`} className="text-primary-600 underline dark:text-primary-400">{p.descripcion}</Link>
                  : p.descripcion}
              </li>
            ))}
          </ul>
          <p className="text-gray-600 dark:text-gray-300">{g.ayuda}</p>
        </div>
      ))}
    </>
  );
}

const CAMPOS: Record<string, { nombre: string; etiqueta: string; entero: boolean; min: number; max?: number }[]> = {
  ALMACEN: [
    { nombre: 'diasEspera', etiqueta: 'Días antes de volver a pedir un producto rechazado (0 a 365)', entero: true, min: 0, max: 365 },
    { nombre: 'maximoProductos', etiqueta: 'Máximo de productos por revisión (1 a 50)', entero: true, min: 1, max: 50 },
  ],
  FINANZAS: [
    { nombre: 'reservaMinima', etiqueta: 'Reserva mínima de dinero (pesos)', entero: false, min: 0 },
    { nombre: 'diasVencimiento', etiqueta: 'Días de cuentas por pagar que se toman en cuenta (0 a 365)', entero: true, min: 0, max: 365 },
  ],
};

const ESTADO_TAREA: Record<string, string> = { PENDIENTE: 'En espera', EN_PROCESO: 'Trabajando' };

interface Props {
  nodo: Nodo;
  puedeCambiar: boolean;
}

export default function PanelDepartamento({ nodo, puedeCambiar }: Props) {
  const qc = useQueryClient();
  const estado = estadoDe(nodo);

  const encender = useMutation({
    mutationFn: (activo: boolean) => agentesApi.estado(nodo.clave, activo),
    onSuccess: (_, activo) => { toast.success(`Agente de ${nodo.nombre} ${activo ? 'encendido' : 'en pausa'}`); },
    onError: (e) => { toast.error(mensajeError(e)); },
    onSettled: () => refrescar(qc),
  });

  return (
    <section aria-label={`Detalle de ${nodo.nombre}`} className="card space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{nodo.nombre}</h2>
        <span className={estado.clase}>{estado.texto}</span>
      </div>

      {nodo.clave === 'DIRECCION' && (
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Aquí decide una persona. Las órdenes que prepararon los agentes están en la lista “Por autorizar”.
        </p>
      )}
      {nodo.clave !== 'DIRECCION' && !nodo.tieneAgente && (
        <p className="text-sm text-gray-600 dark:text-gray-300">Este departamento todavía no tiene un agente.</p>
      )}

      {nodo.tieneAgente && (
        <>
          {puedeCambiar && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                role="switch"
                aria-checked={nodo.activo}
                aria-label={`Agente de ${nodo.nombre}`}
                disabled={encender.isPending}
                onClick={() => encender.mutate(!nodo.activo)}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${nodo.activo ? 'bg-primary-600' : 'bg-gray-300 dark:bg-gray-600'}`}
              >
                <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${nodo.activo ? 'translate-x-5' : ''}`} />
              </button>
              <span className="text-sm">{nodo.activo ? 'Agente encendido' : 'Agente apagado'}</span>
            </div>
          )}
          {puedeCambiar && CAMPOS[nodo.clave] && <Parametros nodo={nodo} />}
          <Actividad nodo={nodo} puedeCambiar={puedeCambiar} />
        </>
      )}
    </section>
  );
}

function Parametros({ nodo }: { nodo: Nodo }) {
  const qc = useQueryClient();
  // Sólo lo que la persona escribió: el refresco no lo pisa
  const [borrador, setBorrador] = useState<Record<string, string>>({});
  const campos = CAMPOS[nodo.clave];
  const valor = (nombre: string) => borrador[nombre] ?? String(nodo.parametros[nombre] ?? '');
  const invalido = campos.find((campo) => {
    if (borrador[campo.nombre] === undefined) return false;
    const texto = borrador[campo.nombre].trim();
    const n = Number(texto);
    return !texto || !Number.isFinite(n) || (campo.entero && !Number.isInteger(n)) || n < campo.min || n > (campo.max ?? Infinity);
  });

  const guardar = useMutation({
    mutationFn: () => agentesApi.parametros(nodo.clave, Object.fromEntries(Object.entries(borrador).map(([k, v]) => [k, Number(v)]))),
    onSuccess: async () => {
      toast.success('Ajustes guardados');
      await refrescar(qc);
      setBorrador({});
    },
    onError: (e) => { toast.error(mensajeError(e)); return refrescar(qc); },
  });

  return (
    <form
      noValidate
      className="space-y-3 border-t pt-3"
      onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }}
    >
      <h3 className="text-sm font-semibold">Ajustes</h3>
      {campos.map((campo) => (
        <label key={campo.nombre} className="block text-sm">
          <span className="text-gray-600 dark:text-gray-300">{campo.etiqueta}</span>
          <input
            type="number"
            min={campo.min}
            max={campo.max}
            step={campo.entero ? 1 : 0.01}
            value={valor(campo.nombre)}
            disabled={guardar.isPending}
            aria-invalid={invalido === campo}
            onChange={(e) => setBorrador((b) => ({ ...b, [campo.nombre]: e.target.value }))}
            className="input-field mt-1"
          />
        </label>
      ))}
      {invalido && <p role="alert" className="text-sm text-red-700 dark:text-red-300">Revise “{invalido.etiqueta}”.</p>}
      <button type="submit" disabled={guardar.isPending || !!invalido || !Object.keys(borrador).length} className="btn-primary text-sm">
        {guardar.isPending ? 'Guardando…' : 'Guardar ajustes'}
      </button>
    </form>
  );
}

function Actividad({ nodo, puedeCambiar }: { nodo: Nodo; puedeCambiar: boolean }) {
  const qc = useQueryClient();
  const detalle = useQuery({
    queryKey: ['agentes', 'detalle', nodo.clave],
    queryFn: () => agentesApi.departamento(nodo.clave).then((r) => r.data),
    refetchInterval: 5000,
  });

  const reintentar = useMutation({
    mutationFn: (id: number) => agentesApi.reintentar(id),
    onSuccess: () => { toast.success('La tarea volvió a la fila'); },
    onError: (e) => { toast.error(mensajeError(e)); },
    onSettled: () => refrescar(qc),
  });

  const tareas: any[] = detalle.data?.tareas ?? [];
  const enCurso = tareas.filter((t) => t.estatus in ESTADO_TAREA);
  const conError = tareas.filter((t) => t.estatus === 'ERROR');
  const bitacora: any[] = (detalle.data?.bitacora ?? []).slice(0, 10);

  return (
    <div className="space-y-4 border-t pt-3">
      {detalle.isError && <ErrorConsulta error={detalle.error} hayDatos={!!detalle.data} onReintentar={() => detalle.refetch()} />}
      {detalle.isPending && <p className="text-sm text-gray-500 dark:text-gray-400">Cargando actividad…</p>}

      {conError.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold mb-2">Tareas con error</h3>
          <ul className="space-y-2">
            {conError.map((t) => (
              <li key={t.id} className="rounded-lg border border-red-300 dark:border-red-800 p-2 text-sm space-y-1">
                <p className="text-xs text-gray-500 dark:text-gray-400">{fechaHora(t.createdAt)} · {t.almacen}</p>
                <p className="break-words">{t.error}</p>
                {puedeCambiar && t.puedeReintentar && (
                  <button type="button" disabled={reintentar.isPending} onClick={() => reintentar.mutate(t.id)} className="btn-secondary text-xs py-1 px-2 disabled:opacity-50">
                    Reintentar
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {enCurso.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold mb-2">Tareas pendientes</h3>
          <ul className="space-y-1 text-sm">
            {enCurso.map((t) => (
              <li key={t.id}>{ESTADO_TAREA[t.estatus]} · {t.almacen} · <span className="text-gray-500 dark:text-gray-400">{fechaHora(t.createdAt)}</span></li>
            ))}
          </ul>
        </div>
      )}

      {detalle.data && (
        <div>
          <h3 className="text-sm font-semibold mb-2">Actividad reciente</h3>
          {bitacora.length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400">Todavía no hay actividad.</p>}
          <ul className="space-y-3 max-h-96 overflow-y-auto">
            {bitacora.map((b) => (
              <li key={b.id} className="text-sm">
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {fechaHora(b.createdAt)} · {b.almacen} · Decidió: {b.origen === 'IA' ? 'IA' : 'Reglas'}
                </p>
                <p className="font-medium break-words">{b.accion}</p>
                <p className="text-gray-600 dark:text-gray-300 break-words">{b.explicacion}</p>
                <NoPedidos sinProveedor={b.datos?.sinProveedor} sinCosto={b.datos?.sinCosto} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
