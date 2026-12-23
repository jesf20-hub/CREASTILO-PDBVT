import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import toast from 'react-hot-toast';
import { agentesApi, purchasesApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { hasPermiso } from '@/components/layout/Sidebar';
import MapaAgentes, { type Conexion, type Nodo } from './MapaAgentes';
import PanelDepartamento, { ErrorConsulta, fechaHora, mensajeError, NoPedidos, refrescar, type Producto } from './PanelDepartamento';

// La pantalla de los agentes: qué hace cada uno y qué órdenes esperan autorización (ADR-017).

interface Mapa {
  ia: string;
  disponible: boolean;
  nodos: Nodo[];
  conexiones: Conexion[];
  almacenes: { id: number; nombre: string; sucursal: string }[];
  porAutorizar: number;
}

interface Orden {
  ordenId: number;
  folio: string;
  proveedor: string;
  almacen: string;
  total: number;
  dictamen: string | null;
  explicacion: string | null;
  /** Cuándo dio Finanzas su opinión. */
  revisadaAt: string | null;
  renglones: { descripcion: string; cantidad: number; costoUnitario: number; total: number }[];
  sinProveedor: Producto[];
  sinCosto: Producto[];
  /** Hay un proveedor no preferido que cobra menos: se avisa, no se cambia solo. */
  masBaratos?: { productoId: number; descripcion: string; proveedor: string; costo: number; costoElegido: number }[];
}

type Accion = { tipo: 'autorizar' | 'rechazar'; orden: Orden };

const IA: Record<string, string> = { ollama: 'Ollama', claude: 'Claude', no: 'Sin IA (deciden las reglas)' };

const DICTAMEN: Record<string, { texto: string; clase: string }> = {
  FAVORABLE: { texto: 'Alcanza el dinero', clase: 'badge-success' },
  CON_RESERVA: { texto: 'Queda justo', clase: 'badge-warning' },
  DESFAVORABLE: { texto: 'No alcanza', clase: 'badge-danger' },
};
const dictamenDe = (d: string | null) => DICTAMEN[d ?? ''] ?? { texto: 'Sin dictamen', clase: 'badge-gray' };

/** El dictamen es de ese momento y sólo descuenta lo ya aprobado y las órdenes de su misma revisión. */
const avisoDictamen = (o: Orden) => o.revisadaAt && `Opinión del ${fechaHora(o.revisadaAt)}; no cuenta otras órdenes por autorizar.`;

const RECORRIDO = ['ALMACEN', 'COMPRAS', 'FINANZAS'];

/** Dónde se detiene una revisión que va en `departamento`, si falta pasar por un agente en pausa. */
function avisoPausa(nodos: Nodo[], departamento: string | null): string {
  const porPasar = departamento ? RECORRIDO.slice(RECORRIDO.indexOf(departamento)) : [];
  const enPausa = porPasar.map((clave) => nodos.find((n) => n.clave === clave)).find((n) => n && !n.activo);
  if (!enPausa) return '';
  return enPausa.clave === departamento
    ? `; espera al agente de ${enPausa.nombre}, que está en pausa, y seguirá cuando se encienda`
    : `; se detendrá al llegar a ${enPausa.nombre}, porque su agente está en pausa`;
}

const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

function MasBaratos({ orden }: { orden: Orden }) {
  if (!orden.masBaratos?.length) return null;
  return (
    <div className="mt-2 rounded-lg bg-yellow-100 px-3 py-2 text-sm text-yellow-900 dark:bg-yellow-900 dark:text-yellow-100">
      <p className="font-medium">Más barato con otro proveedor:</p>
      <ul className="break-words">
        {orden.masBaratos.map((m) => (
          <li key={m.productoId}>{`${m.descripcion} con ${m.proveedor} a ${pesos.format(m.costo)} (en esta orden, ${pesos.format(m.costoElegido)})`}</li>
        ))}
      </ul>
    </div>
  );
}

export default function AgentesPage() {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const puedeCambiar = hasPermiso(user, 'agentes.update');
  const [seleccionado, setSeleccionado] = useState('ALMACEN');
  const [almacenElegido, setAlmacenElegido] = useState<number | null>(null);

  const mapa = useQuery<Mapa>({
    queryKey: ['agentes', 'mapa'],
    queryFn: () => agentesApi.mapa().then((r) => r.data),
    refetchInterval: 5000,
  });
  const datos = mapa.data;

  const revisar = useMutation({
    mutationFn: (almacenId: number) => agentesApi.revisar(almacenId),
    onSuccess: ({ data }) => {
      const pausa = avisoPausa(datos?.nodos ?? [], data.departamento);
      if (data.nuevo) toast.success(`Revisión pedida${pausa}.`);
      else toast(`Ya hay una revisión en curso para ese almacén${pausa}.`);
    },
    onError: (e) => { toast.error(mensajeError(e)); },
    onSettled: () => refrescar(qc),
  });

  const pausarTodos = useMutation({
    mutationFn: () => agentesApi.pausarTodos(),
    onSuccess: () => { toast.success('Todos los agentes quedaron en pausa'); },
    onError: (e) => { toast.error(mensajeError(e)); },
    onSettled: () => refrescar(qc),
  });

  if (!datos) {
    return (
      <div className="space-y-4">
        <h1 className="page-title">Agentes</h1>
        {mapa.isError
          ? <ErrorConsulta error={mapa.error} hayDatos={false} onReintentar={() => mapa.refetch()} />
          : <p className="text-gray-500 dark:text-gray-400">Cargando…</p>}
      </div>
    );
  }

  if (!datos.disponible) {
    return (
      <div className="space-y-4">
        <h1 className="page-title">Agentes</h1>
        <p className="card">Los agentes trabajan en el servidor principal</p>
      </div>
    );
  }

  const almacenId = datos.almacenes.find((a) => a.id === almacenElegido)?.id ?? datos.almacenes[0]?.id;
  const nodo = datos.nodos.find((n) => n.clave === seleccionado);
  const detenidos = datos.nodos.filter((n) => n.tieneAgente && !n.activo && n.pendientes > 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Agentes</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">IA: {IA[datos.ia] ?? datos.ia}</p>
        </div>
        {puedeCambiar && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Almacén"
              value={almacenId ?? ''}
              disabled={!datos.almacenes.length}
              onChange={(e) => setAlmacenElegido(Number(e.target.value))}
              className="input-field w-auto max-w-full"
            >
              {!datos.almacenes.length && <option value="">Sin almacenes</option>}
              {datos.almacenes.map((a) => <option key={a.id} value={a.id}>{a.nombre} ({a.sucursal})</option>)}
            </select>
            <button type="button" className="btn-primary" disabled={!almacenId || revisar.isPending} onClick={() => revisar.mutate(almacenId!)}>
              Revisar ahora
            </button>
            {datos.nodos.some((n) => n.activo) && (
              <button type="button" className="btn-secondary disabled:opacity-50" disabled={pausarTodos.isPending} onClick={() => pausarTodos.mutate()}>
                Pausar todos
              </button>
            )}
          </div>
        )}
      </div>

      {puedeCambiar && !datos.almacenes.length && (
        <p className="text-sm text-gray-600 dark:text-gray-300">
          No hay almacenes que revisar: hace falta un almacén activo, que no sea camioneta, en una sucursal sin servidor propio.
        </p>
      )}
      {detenidos.map((n) => (
        <p key={n.clave} role="status" className="rounded-lg bg-yellow-100 px-3 py-2 text-sm text-yellow-900 dark:bg-yellow-900 dark:text-yellow-100">
          Hay una revisión en espera: seguirá cuando se encienda el agente de {n.nombre}.
        </p>
      ))}
      {mapa.isError && <ErrorConsulta error={mapa.error} hayDatos onReintentar={() => mapa.refetch()} />}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3 xl:items-start">
        <div className="card p-4 xl:col-span-2">
          {datos.nodos.length
            ? (
              <MapaAgentes
                nodos={datos.nodos}
                conexiones={datos.conexiones}
                porAutorizar={datos.porAutorizar}
                seleccionado={seleccionado}
                onSeleccionar={setSeleccionado}
              />
            )
            : <p className="text-gray-500 dark:text-gray-400">Los departamentos de los agentes todavía no están dados de alta.</p>}
        </div>
        {nodo && <PanelDepartamento key={nodo.clave} nodo={nodo} puedeCambiar={puedeCambiar} />}
      </div>

      <PorAutorizar
        puedeAutorizar={hasPermiso(user, 'purchases.approve')}
        puedeRechazar={hasPermiso(user, 'purchases.cancel')}
      />
    </div>
  );
}

function PorAutorizar({ puedeAutorizar, puedeRechazar }: { puedeAutorizar: boolean; puedeRechazar: boolean }) {
  const qc = useQueryClient();
  const [abiertas, setAbiertas] = useState<number[]>([]);
  const [accion, setAccion] = useState<Accion | null>(null);

  const ordenes = useQuery<Orden[]>({
    queryKey: ['agentes', 'por-autorizar'],
    queryFn: () => agentesApi.porAutorizar().then((r) => r.data),
    refetchInterval: 5000,
  });

  const resolver = useMutation({
    mutationFn: ({ tipo, orden, motivo }: Accion & { motivo: string }) =>
      tipo === 'autorizar' ? purchasesApi.approveOrder(orden.ordenId) : purchasesApi.cancelOrder(orden.ordenId, motivo),
    onSuccess: (_, { tipo, orden }) => {
      toast.success(`Orden ${orden.folio} ${tipo === 'autorizar' ? 'autorizada' : 'rechazada'}`);
      setAccion(null);
    },
    onError: (e) => { toast.error(mensajeError(e)); },
    onSettled: () => refrescar(qc),
  });

  const alternar = (id: number) => setAbiertas((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));

  return (
    <section aria-labelledby="por-autorizar" className="card space-y-3 p-4">
      <h2 id="por-autorizar" className="text-lg font-semibold">Por autorizar</h2>
      {ordenes.isError && <ErrorConsulta error={ordenes.error} hayDatos={!!ordenes.data} onReintentar={() => ordenes.refetch()} />}
      {ordenes.isPending && <p className="text-sm text-gray-500 dark:text-gray-400">Cargando órdenes…</p>}
      {ordenes.data?.length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400">No hay órdenes por autorizar.</p>}

      <ul className="divide-y">
        {ordenes.data?.map((o) => {
          const abierta = abiertas.includes(o.ordenId);
          const dictamen = dictamenDe(o.dictamen);
          return (
            <li key={o.ordenId} className="py-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <button type="button" aria-expanded={abierta} onClick={() => alternar(o.ordenId)} className="flex min-w-0 flex-1 basis-64 items-center gap-2 text-left">
                  <ChevronDown aria-hidden="true" className={`w-4 h-4 shrink-0 transition-transform ${abierta ? 'rotate-180' : ''}`} />
                  <span className="min-w-0">
                    <span className="block font-mono text-sm">{o.folio}</span>
                    <span className="block text-sm break-words">{o.proveedor}</span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">{o.almacen}</span>
                  </span>
                </button>
                <span className="font-semibold">{pesos.format(o.total)}</span>
                <span className={dictamen.clase}>{dictamen.texto}</span>
                {(puedeAutorizar || puedeRechazar) && (
                  <div className="flex gap-2">
                    {puedeAutorizar && (
                      <button type="button" className="btn-primary text-sm" disabled={resolver.isPending} onClick={() => setAccion({ tipo: 'autorizar', orden: o })}>
                        Autorizar
                      </button>
                    )}
                    {puedeRechazar && (
                      <button type="button" className="btn-danger text-sm disabled:opacity-50" disabled={resolver.isPending} onClick={() => setAccion({ tipo: 'rechazar', orden: o })}>
                        Rechazar
                      </button>
                    )}
                  </div>
                )}
              </div>
              {avisoDictamen(o) && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{avisoDictamen(o)}</p>}
              <MasBaratos orden={o} />
              {abierta && <DetalleOrden orden={o} />}
            </li>
          );
        })}
      </ul>

      {accion && (
        <Confirmacion
          accion={accion}
          ocupado={resolver.isPending}
          onCerrar={() => setAccion(null)}
          onConfirmar={(motivo) => resolver.mutate({ ...accion, motivo })}
        />
      )}
    </section>
  );
}

function DetalleOrden({ orden }: { orden: Orden }) {
  return (
    <div className="mt-3 space-y-3 text-sm">
      <p className="break-words">{orden.explicacion ?? 'Finanzas no dejó explicación para esta orden.'}</p>
      {/* contain: el ancho de la tabla no estira la página en pantalla chica */}
      <div className="overflow-x-auto [contain:inline-size]">
        <table className="w-full min-w-[28rem]">
          <thead>
            <tr className="border-b text-left text-gray-500 dark:text-gray-400">
              <th className="py-2 font-medium">Producto</th>
              <th className="py-2 text-right font-medium">Cantidad</th>
              <th className="py-2 text-right font-medium">Costo sin IVA</th>
              <th className="py-2 text-right font-medium">Total con IVA</th>
            </tr>
          </thead>
          <tbody>
            {orden.renglones.map((r, i) => (
              <tr key={i} className="border-b">
                <td className="py-2">{r.descripcion}</td>
                <td className="py-2 text-right">{r.cantidad.toLocaleString('es-MX')}</td>
                <td className="py-2 text-right">{pesos.format(r.costoUnitario)}</td>
                <td className="py-2 text-right">{pesos.format(r.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <NoPedidos sinProveedor={orden.sinProveedor} sinCosto={orden.sinCosto} />
    </div>
  );
}

function Confirmacion({ accion: { tipo, orden }, ocupado, onCerrar, onConfirmar }: {
  accion: Accion;
  ocupado: boolean;
  onCerrar: () => void;
  onConfirmar: (motivo: string) => void;
}) {
  const [motivo, setMotivo] = useState('');
  const rechazar = tipo === 'rechazar';
  return (
    <Dialogo titulo={`${rechazar ? 'Rechazar' : 'Autorizar'} la orden ${orden.folio}`} onCerrar={onCerrar}>
      <form
        className="space-y-4"
        onSubmit={(e) => { e.preventDefault(); if (!rechazar || motivo.trim()) onConfirmar(motivo.trim()); }}
      >
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-gray-500 dark:text-gray-400">Proveedor</dt>
          <dd className="break-words">{orden.proveedor}</dd>
          <dt className="text-gray-500 dark:text-gray-400">Total</dt>
          <dd className="font-semibold">{pesos.format(orden.total)}</dd>
          <dt className="text-gray-500 dark:text-gray-400">Dictamen</dt>
          <dd><span className={dictamenDe(orden.dictamen).clase}>{dictamenDe(orden.dictamen).texto}</span></dd>
        </dl>
        {avisoDictamen(orden) && <p className="text-xs text-gray-500 dark:text-gray-400">{avisoDictamen(orden)}</p>}
        <MasBaratos orden={orden} />
        {rechazar && (
          <label className="block text-sm">
            Motivo del rechazo
            <textarea data-foco rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} className="input-field mt-1" />
          </label>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" data-foco={rechazar ? undefined : true} onClick={onCerrar} className="btn-secondary">Volver</button>
          <button
            type="submit"
            disabled={ocupado || (rechazar && !motivo.trim())}
            className={`${rechazar ? 'btn-danger disabled:opacity-50' : 'btn-primary'}`}
          >
            {rechazar ? 'Rechazar orden' : 'Sí, autorizar'}
          </button>
        </div>
      </form>
    </Dialogo>
  );
}

/** Toma el foco al abrir (en `data-foco`), lo regresa al cerrar y se cierra con Escape. */
function Dialogo({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    caja.current?.querySelector<HTMLElement>('[data-foco]')?.focus();
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar.current(); };
    window.addEventListener('keydown', tecla);
    return () => {
      window.removeEventListener('keydown', tecla);
      anterior?.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onCerrar}>
      <div
        ref={caja}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialogo-titulo"
        className="max-h-full w-full max-w-md overflow-y-auto rounded-xl bg-white p-6 dark:bg-gray-800"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="dialogo-titulo" className="mb-4 font-semibold">{titulo}</h3>
        {children}
      </div>
    </div>
  );
}
