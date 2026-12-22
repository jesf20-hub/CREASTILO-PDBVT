import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, CheckCircle2, PackageCheck, Plus, Truck, Undo2, X, XCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { motivosApi, rutasApi, usersApi, warehousesApi } from '@/services/api';
import { usePinAutorizacion } from '@/components/ui/PinAutorizacion';

const money = (n: number | string) => `$${Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n: number | string) => Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 3 });
const hoy = () => new Date().toLocaleDateString('en-CA');
const errorMsg = (err: any, def: string) => err?.response?.data?.message || def;

const ESTATUS: Record<string, { texto: string; clase: string }> = {
  PLANEADA: { texto: 'Planeada', clase: 'badge-gray' },
  CARGADA: { texto: 'Cargada', clase: 'badge-info' },
  EN_RUTA: { texto: 'En ruta', clase: 'badge-warning' },
  CERRADA: { texto: 'Cerrada', clase: 'badge-success' },
  CANCELADA: { texto: 'Cancelada', clase: 'badge-danger' },
};
const PARADA: Record<string, { texto: string; clase: string }> = {
  PENDIENTE: { texto: 'Pendiente', clase: 'badge-gray' },
  ENTREGADO: { texto: 'Entregado', clase: 'badge-success' },
  ENTREGADO_PARCIAL: { texto: 'Entrega parcial', clase: 'badge-warning' },
  NO_ENTREGADO: { texto: 'No entregado', clase: 'badge-danger' },
};
const nombreCliente = (c: any) => c?.nombreComercial || c?.razonSocial || c?.codigo || '';

function Modal({ titulo, onClose, children, ancho = 'max-w-lg' }: { titulo: string; onClose: () => void; children: React.ReactNode; ancho?: string }) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className={`bg-white dark:bg-gray-800 rounded-xl p-6 w-full ${ancho} max-h-[90vh] overflow-y-auto`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={titulo}>
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-semibold text-lg">{titulo}</h3>
          <button onClick={onClose} aria-label="Cerrar"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default function RepartoPage() {
  const qc = useQueryClient();
  const [estatus, setEstatus] = useState('');
  const [rutaId, setRutaId] = useState<number | null>(null);
  const [planeando, setPlaneando] = useState(false);

  const { data: lista, isLoading } = useQuery({
    queryKey: ['rutas', estatus],
    queryFn: () => rutasApi.list({ estatus: estatus || undefined, page: 1 }).then((r) => r.data),
  });

  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ['rutas'] });
    qc.invalidateQueries({ queryKey: ['ruta'] });
    qc.invalidateQueries({ queryKey: ['rutas-vehiculos'] });
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <div>
          <h1 className="page-title flex items-center gap-2"><Truck className="w-6 h-6" /> Rutas de reparto</h1>
          <p className="text-sm text-gray-500">Carga la camioneta con los pedidos, entrega en cada parada y al cerrar regresa lo que sobró.</p>
        </div>
        <button onClick={() => setPlaneando(true)} className="btn-primary flex items-center gap-2"><Plus className="w-4 h-4" /> Planear ruta</button>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Estatus de la ruta">
        {[['', 'Todas'], ...Object.entries(ESTATUS).map(([k, v]) => [k, v.texto])].map(([k, t]) => (
          <button key={k} role="tab" aria-selected={estatus === k} onClick={() => setEstatus(k)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium ${estatus === k ? 'bg-primary-600 text-white' : 'bg-gray-100 hover:bg-gray-200 dark:bg-gray-700'}`}>
            {t}
          </button>
        ))}
      </div>

      <div className="card p-0">
        <table className="w-full">
          <thead className="border-b bg-gray-50 dark:bg-gray-700">
            <tr>
              {['Folio', 'Ruta', 'Fecha', 'Camioneta', 'Chofer', 'Paradas', 'Estatus'].map((h) => (
                <th key={h} className="text-left px-4 py-3 text-sm font-medium text-gray-500">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && <tr><td colSpan={7} className="text-center py-8 text-gray-400">Cargando…</td></tr>}
            {!isLoading && !lista?.data?.length && <tr><td colSpan={7} className="text-center py-8 text-gray-400">No hay rutas</td></tr>}
            {lista?.data?.map((r: any) => {
              const atendidas = r.paradas.filter((p: any) => p.estatus !== 'PENDIENTE').length;
              return (
                <tr key={r.id} className="hover:bg-gray-50 dark:hover:bg-gray-700 cursor-pointer" onClick={() => setRutaId(r.id)}>
                  <td className="px-4 py-3 text-sm font-mono"><button className="text-primary-600 hover:underline">{r.folio}</button></td>
                  <td className="px-4 py-3 text-sm">{r.nombre}</td>
                  <td className="px-4 py-3 text-sm">{r.fecha?.slice(0, 10)}</td>
                  <td className="px-4 py-3 text-sm">{r.vehiculo?.nombre}</td>
                  <td className="px-4 py-3 text-sm">{r.chofer ? `${r.chofer.nombre} ${r.chofer.apellidos}` : '—'}</td>
                  <td className="px-4 py-3 text-sm">{atendidas} / {r.paradas.length}</td>
                  <td className="px-4 py-3"><span className={ESTATUS[r.estatus]?.clase}>{ESTATUS[r.estatus]?.texto ?? r.estatus}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {planeando && <PlanearRuta onClose={() => setPlaneando(false)} onCreada={(id) => { setPlaneando(false); refrescar(); setRutaId(id); }} />}
      {rutaId && <DetalleRuta id={rutaId} onClose={() => setRutaId(null)} refrescar={refrescar} />}
    </div>
  );
}

function PlanearRuta({ onClose, onCreada }: { onClose: () => void; onCreada: (id: number) => void }) {
  const [fecha, setFecha] = useState(hoy());
  const [nombre, setNombre] = useState('');
  const [vehiculoId, setVehiculoId] = useState<number | ''>('');
  const [origenId, setOrigenId] = useState<number | ''>('');
  const [choferId, setChoferId] = useState<number | ''>('');
  const [seleccion, setSeleccion] = useState<number[]>([]);

  const { data: vehiculos } = useQuery({ queryKey: ['rutas-vehiculos'], queryFn: () => rutasApi.vehiculos().then((r) => r.data) });
  const { data: almacenes } = useQuery({ queryKey: ['warehouses'], queryFn: () => warehousesApi.list().then((r) => r.data) });
  const { data: usuarios } = useQuery({
    queryKey: ['usuarios-activos'],
    queryFn: () => usersApi.list({ limit: 200 }).then((r: any) => (Array.isArray(r.data) ? r.data : r.data?.data || []).filter((u: any) => u.estatus === 'ACTIVO')),
  });
  const vehiculo = vehiculos?.find((v: any) => v.id === vehiculoId);
  const bodegas = (almacenes || []).filter((a: any) => a.tipo !== 'VEHICULO' && a.activo !== false && (!vehiculo || a.sucursalId === vehiculo.sucursalId));
  const { data: pedidos, isLoading: cargandoPedidos } = useQuery({
    queryKey: ['rutas-pedidos', origenId],
    queryFn: () => rutasApi.pedidosDisponibles(Number(origenId)).then((r) => r.data),
    enabled: !!origenId,
  });

  const crear = useMutation({
    mutationFn: () => rutasApi.plan({ fecha, nombre: nombre || undefined, vehiculoAlmacenId: vehiculoId, origenAlmacenId: origenId, choferId: choferId || undefined, pedidoIds: seleccion }),
    onSuccess: (r) => { toast.success(`Ruta ${r.data.folio} planeada`); onCreada(r.data.id); },
    onError: (err) => toast.error(errorMsg(err, 'No se pudo planear la ruta')),
  });

  const alternar = (id: number) => setSeleccion((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const mover = (i: number, d: number) => setSeleccion((s) => {
    const n = [...s];
    const j = i + d;
    if (j < 0 || j >= n.length) return s;
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });

  return (
    <Modal titulo="Planear ruta" onClose={onClose} ancho="max-w-3xl">
      <form onSubmit={(e) => { e.preventDefault(); crear.mutate(); }} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="r-fecha" className="block text-sm font-medium mb-1">Fecha</label>
            <input id="r-fecha" type="date" className="input-field" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
          </div>
          <div>
            <label htmlFor="r-nombre" className="block text-sm font-medium mb-1">Nombre (opcional)</label>
            <input id="r-nombre" className="input-field" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Camioneta — fecha" maxLength={150} />
          </div>
          <div>
            <label htmlFor="r-veh" className="block text-sm font-medium mb-1">Camioneta</label>
            <select id="r-veh" className="input-field" value={vehiculoId} onChange={(e) => { setVehiculoId(Number(e.target.value) || ''); setOrigenId(''); setSeleccion([]); }} required>
              <option value="">Elige…</option>
              {vehiculos?.map((v: any) => (
                <option key={v.id} value={v.id} disabled={!!v.rutaAbierta}>{v.nombre}{v.rutaAbierta ? ` (en ${v.rutaAbierta.folio})` : ''}</option>
              ))}
            </select>
            {vehiculos && !vehiculos.length && <p className="text-xs text-amber-700 mt-1">No hay camionetas. Da de alta un almacén de tipo “Camioneta (reparto)” en Almacenes.</p>}
          </div>
          <div>
            <label htmlFor="r-origen" className="block text-sm font-medium mb-1">Sale de la bodega</label>
            <select id="r-origen" className="input-field" value={origenId} onChange={(e) => { setOrigenId(Number(e.target.value) || ''); setSeleccion([]); }} required disabled={!vehiculoId}>
              <option value="">Elige…</option>
              {bodegas.map((a: any) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="r-chofer" className="block text-sm font-medium mb-1">Chofer</label>
            <select id="r-chofer" className="input-field" value={choferId} onChange={(e) => setChoferId(Number(e.target.value) || '')}>
              <option value="">Sin asignar</option>
              {usuarios?.map((u: any) => <option key={u.id} value={u.id}>{u.nombre} {u.apellidos}</option>)}
            </select>
          </div>
        </div>

        {origenId && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <p className="text-sm font-medium mb-2">Pedidos por surtir</p>
              <div className="border rounded-lg divide-y max-h-72 overflow-y-auto">
                {cargandoPedidos && <p className="p-3 text-sm text-gray-400">Cargando…</p>}
                {!cargandoPedidos && !pedidos?.length && <p className="p-3 text-sm text-gray-400">No hay pedidos pendientes de esta sucursal.</p>}
                {pedidos?.map((p: any) => (
                  <label key={p.id} className="flex items-start gap-2 p-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-700 cursor-pointer">
                    <input type="checkbox" checked={seleccion.includes(p.id)} onChange={() => alternar(p.id)} className="mt-1" />
                    <span>
                      <span className="font-medium">{nombreCliente(p.cliente)}</span> <span className="text-gray-500 font-mono text-xs">{p.folio}</span>
                      <span className="block text-xs text-gray-500">{p.detalles.length} productos · {money(p.total)}{p.estatus === 'ENTREGADO_PARCIAL' ? ' · resto de una entrega parcial' : ''}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <p className="text-sm font-medium mb-2">Orden de visita</p>
              <ol className="border rounded-lg divide-y max-h-72 overflow-y-auto">
                {!seleccion.length && <li className="p-3 text-sm text-gray-400">Marca los pedidos que lleva la camioneta.</li>}
                {seleccion.map((id, i) => {
                  const p = pedidos?.find((x: any) => x.id === id);
                  return (
                    <li key={id} className="flex items-center gap-2 p-2 text-sm">
                      <span className="w-6 text-gray-500">{i + 1}.</span>
                      <span className="flex-1">{nombreCliente(p?.cliente)}</span>
                      <button type="button" onClick={() => mover(i, -1)} aria-label="Subir" className="p-1 hover:bg-gray-100 rounded"><ArrowUp className="w-4 h-4" /></button>
                      <button type="button" onClick={() => mover(i, 1)} aria-label="Bajar" className="p-1 hover:bg-gray-100 rounded"><ArrowDown className="w-4 h-4" /></button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary">Cancelar</button>
          <button type="submit" className="btn-primary" disabled={!seleccion.length || crear.isPending}>Planear ruta</button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Cierre de ruta con conteo de lo que regresó (Fase 5, ADR-015). Lo que el sistema cree
 * que trae la camioneta y no regresó se registra como merma; el resto vuelve a la bodega.
 */
function CerrarRuta({ ruta, onClose, onCerrada }: { ruta: any; onClose: () => void; onCerrada: () => void }) {
  const [regreso, setRegreso] = useState<Record<number, string>>(() =>
    Object.fromEntries(ruta.aBordo.map((i: any) => [i.productoId, String(Number(i.existenciaActual))])));
  const [motivoId, setMotivoId] = useState<number | ''>('');
  const [notas, setNotas] = useState('');
  const { data: motivos } = useQuery({ queryKey: ['motivos', 'MERMA'], queryFn: () => motivosApi.list('MERMA').then((r) => r.data) });
  const faltantes = ruta.aBordo
    .map((i: any) => ({ productoId: i.productoId, nombre: i.producto.descripcionCorta, cantidad: Math.round((Number(i.existenciaActual) - Number(regreso[i.productoId] || 0)) * 10000) / 10000 }))
    .filter((f: any) => f.cantidad > 0);
  const invalido = ruta.aBordo.some((i: any) => { const v = Number(regreso[i.productoId]); return regreso[i.productoId] === '' || isNaN(v) || v < 0 || v > Number(i.existenciaActual); });
  const cerrar = useMutation({
    mutationFn: () => rutasApi.cerrar(ruta.id, faltantes.length
      ? { faltantes: faltantes.map((f: any) => ({ productoId: f.productoId, cantidad: f.cantidad })), ...(motivoId ? { motivoFaltanteId: Number(motivoId) } : {}), ...(notas.trim() ? { notas: notas.trim() } : {}) }
      : {}),
    onSuccess: () => { toast.success(faltantes.length ? 'Ruta cerrada: el faltante quedó como merma y el resto regresó a la bodega' : 'Ruta cerrada: el sobrante regresó a la bodega'); onCerrada(); },
    onError: (err: any) => toast.error(errorMsg(err, 'No se pudo cerrar la ruta')),
  });
  return (
    <Modal titulo={`Cerrar ${ruta.folio}`} onClose={onClose} ancho="max-w-xl">
      <div className="space-y-4">
        <p className="text-sm text-gray-600">Las paradas sin atender quedan como no entregadas. Cuenta lo que regresó en la camioneta: lo que falte se registra como merma.</p>
        {!ruta.aBordo.length ? <p className="text-sm text-gray-400">La camioneta regresa vacía.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="border-b"><th className="text-left py-2">Producto</th><th className="text-right py-2">Según el sistema</th><th className="text-right py-2 w-32">Regresó</th></tr></thead>
            <tbody>
              {ruta.aBordo.map((i: any) => (
                <tr key={i.id} className="border-b">
                  <td className="py-2">{i.producto.descripcionCorta}</td>
                  <td className="py-2 text-right">{num(i.existenciaActual)}</td>
                  <td className="py-2 text-right">
                    <input type="number" min={0} max={Number(i.existenciaActual)} step="any" aria-label={`Regresó de ${i.producto.descripcionCorta}`}
                      value={regreso[i.productoId] ?? ''} onChange={(e) => setRegreso({ ...regreso, [i.productoId]: e.target.value })} className="input-field w-28 text-right" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {faltantes.length > 0 && (
          <div className="rounded-lg bg-red-50 dark:bg-red-900/20 p-3 space-y-3">
            <p className="text-sm text-red-700 dark:text-red-300">Faltan: {faltantes.map((f: any) => `${num(f.cantidad)} ${f.nombre}`).join(', ')}. Se registra como merma de la camioneta.</p>
            <select aria-label="Motivo del faltante" value={motivoId} onChange={(e) => setMotivoId(e.target.value ? Number(e.target.value) : '')} className="input-field">
              <option value="">Automático: Faltante / robo</option>
              {motivos?.map((m: any) => <option key={m.id} value={m.id}>{m.descripcion}</option>)}
            </select>
            <input aria-label="Notas del faltante" placeholder="Notas (opcional)" value={notas} onChange={(e) => setNotas(e.target.value)} className="input-field" />
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Volver</button>
          <button className="btn-primary" disabled={invalido || cerrar.isPending} onClick={() => cerrar.mutate()}>{cerrar.isPending ? 'Cerrando…' : 'Cerrar ruta'}</button>
        </div>
      </div>
    </Modal>
  );
}

function DetalleRuta({ id, onClose, refrescar }: { id: number; onClose: () => void; refrescar: () => void }) {
  const { data: ruta, isLoading } = useQuery({ queryKey: ['ruta', id], queryFn: () => rutasApi.get(id).then((r) => r.data) });
  const [entregando, setEntregando] = useState<any>(null);
  const [noEntrega, setNoEntrega] = useState<any>(null);
  const [cancelando, setCancelando] = useState(false);
  const [motivoCancel, setMotivoCancel] = useState('');
  const [cerrando, setCerrando] = useState(false);

  const accion = (fn: () => Promise<any>, ok: string) => ({
    mutationFn: fn,
    onSuccess: () => { toast.success(ok); refrescar(); },
    onError: (err: any) => toast.error(errorMsg(err, 'No se pudo completar')),
  });
  const cargar = useMutation(accion(() => rutasApi.cargar(id), 'Camioneta cargada'));
  const cancelar = useMutation({ ...accion(() => rutasApi.cancelar(id, motivoCancel), 'Ruta cancelada'), onSettled: () => setCancelando(false) });

  const enCamino = ruta && ['CARGADA', 'EN_RUTA'].includes(ruta.estatus);
  const abierta = ruta && ['PLANEADA', 'CARGADA', 'EN_RUTA'].includes(ruta.estatus);

  return (
    <Modal titulo={ruta ? `${ruta.folio} · ${ruta.nombre}` : 'Ruta'} onClose={onClose} ancho="max-w-4xl">
      {isLoading || !ruta ? <p className="text-gray-400">Cargando…</p> : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <span><span className={ESTATUS[ruta.estatus]?.clase}>{ESTATUS[ruta.estatus]?.texto}</span></span>
            <span>Camioneta: <b>{ruta.vehiculo?.nombre}</b></span>
            <span>Sale de: <b>{ruta.origen?.nombre}</b></span>
            <span>Chofer: <b>{ruta.chofer ? `${ruta.chofer.nombre} ${ruta.chofer.apellidos}` : '—'}</b></span>
            <span>Fecha: <b>{ruta.fecha?.slice(0, 10)}</b></span>
          </div>
          {ruta.motivoCancelacion && <p className="text-sm text-red-700">Cancelada: {ruta.motivoCancelacion}</p>}

          {abierta && (
            <div className="flex flex-wrap gap-2">
              {ruta.estatus === 'PLANEADA' && (
                <button className="btn-primary flex items-center gap-2" disabled={cargar.isPending} onClick={() => cargar.mutate()}>
                  <PackageCheck className="w-4 h-4" /> Cargar camioneta
                </button>
              )}
              {enCamino && (
                <button className="btn-primary flex items-center gap-2" onClick={() => setCerrando(true)}>
                  <CheckCircle2 className="w-4 h-4" /> Cerrar ruta
                </button>
              )}
              <button className="btn-secondary flex items-center gap-2" onClick={() => setCancelando(true)}><XCircle className="w-4 h-4" /> Cancelar ruta</button>
            </div>
          )}

          <div>
            <h4 className="font-medium mb-2">Paradas</h4>
            <div className="space-y-3">
              {ruta.paradas.map((p: any) => (
                <div key={p.id} className="border rounded-lg p-3">
                  <div className="flex justify-between items-start gap-2 flex-wrap">
                    <div>
                      <p className="font-medium">{p.secuencia}. {nombreCliente(p.cliente)} <span className="text-xs text-gray-500 font-mono">{p.pedido.folio}</span></p>
                      <p className="text-xs text-gray-500">{[p.cliente.direccion, p.cliente.colonia, p.cliente.contactoTelefono].filter(Boolean).join(' · ')}</p>
                      {p.recibio && <p className="text-xs text-gray-600">Recibió: {p.recibio}</p>}
                      {p.notas && <p className="text-xs text-gray-600">{p.notas}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={PARADA[p.estatus]?.clase}>{PARADA[p.estatus]?.texto}</span>
                      {enCamino && p.estatus === 'PENDIENTE' && (
                        <>
                          <button className="btn-primary text-sm py-1" onClick={() => setEntregando(p)}>Entregar</button>
                          <button className="btn-secondary text-sm py-1" onClick={() => setNoEntrega(p)}>No entregado</button>
                        </>
                      )}
                    </div>
                  </div>
                  <table className="w-full text-sm mt-2">
                    <thead className="text-xs text-gray-500">
                      <tr><th className="text-left font-normal">Producto</th><th className="text-right font-normal">Pedido</th><th className="text-right font-normal">En camioneta</th><th className="text-right font-normal">Entregado</th></tr>
                    </thead>
                    <tbody>
                      {p.pedido.detalles.map((d: any) => (
                        <tr key={d.id}>
                          <td>{d.producto.descripcionCorta}</td>
                          <td className="text-right">{num(d.cantidad)}</td>
                          <td className="text-right">{num(d.cantidadEnTransito)}</td>
                          <td className="text-right">{num(d.cantidadEntregada)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          </div>

          {abierta && ruta.estatus !== 'PLANEADA' && (
            <div>
              <h4 className="font-medium mb-2">A bordo</h4>
              {!ruta.aBordo.length ? <p className="text-sm text-gray-400">La camioneta va vacía.</p> : (
                <ul className="text-sm grid grid-cols-1 sm:grid-cols-2 gap-1">
                  {ruta.aBordo.map((i: any) => <li key={i.id} className="flex justify-between border-b py-1"><span>{i.producto.descripcionCorta}</span><b>{num(i.existenciaActual)}</b></li>)}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {entregando && <EntregarParada ruta={ruta} parada={entregando} onClose={() => setEntregando(null)} onListo={() => { setEntregando(null); refrescar(); }} />}
      {noEntrega && <NoEntregado rutaId={id} parada={noEntrega} onClose={() => setNoEntrega(null)} onListo={() => { setNoEntrega(null); refrescar(); }} />}
      {cerrando && ruta && <CerrarRuta ruta={ruta} onClose={() => setCerrando(false)} onCerrada={() => { setCerrando(false); refrescar(); }} />}
      {cancelando && (
        <Modal titulo="Cancelar ruta" onClose={() => setCancelando(false)} ancho="max-w-sm">
          <form onSubmit={(e) => { e.preventDefault(); cancelar.mutate(); }}>
            <p className="text-sm text-gray-600 mb-3">Si ya se cargó, la mercancía regresa a la bodega. Las entregas ya hechas se quedan.</p>
            <label htmlFor="r-cancel" className="block text-sm font-medium mb-1">Motivo</label>
            <input id="r-cancel" className="input-field mb-4" value={motivoCancel} onChange={(e) => setMotivoCancel(e.target.value)} required maxLength={500} autoFocus />
            <button type="submit" className="btn-danger w-full" disabled={cancelar.isPending}>Cancelar ruta</button>
          </form>
        </Modal>
      )}
    </Modal>
  );
}

function EntregarParada({ ruta, parada, onClose, onListo }: { ruta: any; parada: any; onClose: () => void; onListo: () => void }) {
  const lineas = parada.pedido.detalles.filter((d: any) => Number(d.cantidadEnTransito) > 0);
  const [cantidades, setCantidades] = useState<Record<number, string>>(() => Object.fromEntries(lineas.map((d: any) => [d.id, String(Number(d.cantidadEnTransito))])));
  const credito = Number(parada.cliente.limiteCredito) > 0;
  const [tipoVenta, setTipoVenta] = useState<'CONTADO' | 'CREDITO'>(credito ? 'CREDITO' : 'CONTADO');
  const [metodo, setMetodo] = useState('EFECTIVO');
  const [monto, setMonto] = useState('');
  const [recibio, setRecibio] = useState('');
  const [notas, setNotas] = useState('');
  const pin = usePinAutorizacion();

  // IVA aproximado con la proporción del pedido; el total exacto lo calcula el servidor.
  const tasa = Number(parada.pedido.subtotal) > 0 ? Number(parada.pedido.iva) / Number(parada.pedido.subtotal) : 0;
  const estimado = useMemo(
    () => lineas.reduce((s: number, d: any) => s + (Number(cantidades[d.id]) || 0) * Number(d.precioUnitario), 0) * (1 + tasa),
    [cantidades, lineas, tasa],
  );

  const entregar = useMutation({
    mutationFn: (pinSupervisor?: string) => {
      const pago = Number(monto || 0);
      return rutasApi.entregar(ruta.id, parada.id, {
        tipoVenta,
        items: lineas.map((d: any) => ({ pedidoDetalleId: d.id, cantidad: Number(cantidades[d.id]) || 0 })),
        pagos: pago > 0 ? [{ metodoPago: metodo, monto: pago }] : [],
        recibio: recibio || undefined,
        notas: notas || undefined,
        pinSupervisor,
      });
    },
    onSuccess: (r) => {
      const v = r.data.venta;
      toast.success(`Entregado. Venta ${v.folio} por ${money(v.total)}${Number(v.cambio) > 0 ? `, cambio ${money(v.cambio)}` : ''}`);
      onListo();
    },
    onError: (err) => { if (!pin.solicitar(err, (p) => entregar.mutate(p))) toast.error(errorMsg(err, 'No se pudo registrar la entrega')); },
  });

  return (
    <Modal titulo={`Entregar a ${nombreCliente(parada.cliente)}`} onClose={onClose} ancho="max-w-xl">
      <form onSubmit={(e) => { e.preventDefault(); entregar.mutate(undefined); }} className="space-y-4">
        <table className="w-full text-sm">
          <thead className="text-xs text-gray-500"><tr><th className="text-left font-normal">Producto</th><th className="text-right font-normal">Precio</th><th className="text-right font-normal">En camioneta</th><th className="text-right font-normal w-28">Recibe</th></tr></thead>
          <tbody>
            {lineas.map((d: any) => (
              <tr key={d.id}>
                <td>{d.producto.descripcionCorta}</td>
                <td className="text-right">{money(d.precioUnitario)}</td>
                <td className="text-right">{num(d.cantidadEnTransito)}</td>
                <td className="text-right">
                  <input type="number" min={0} max={Number(d.cantidadEnTransito)} step="any" className="input-field py-1 text-right" aria-label={`Cantidad que recibe de ${d.producto.descripcionCorta}`}
                    value={cantidades[d.id]} onChange={(e) => setCantidades({ ...cantidades, [d.id]: e.target.value })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-sm text-right">Total aproximado: <b>{money(estimado)}</b></p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="e-tipo" className="block text-sm font-medium mb-1">Venta</label>
            <select id="e-tipo" className="input-field" value={tipoVenta} onChange={(e) => setTipoVenta(e.target.value as any)}>
              <option value="CONTADO">Contado</option>
              <option value="CREDITO">Crédito</option>
            </select>
          </div>
          <div>
            <label htmlFor="e-metodo" className="block text-sm font-medium mb-1">Cobra con</label>
            <select id="e-metodo" className="input-field" value={metodo} onChange={(e) => setMetodo(e.target.value)}>
              <option value="EFECTIVO">Efectivo</option>
              <option value="TRANSFERENCIA">Transferencia</option>
              <option value="TARJETA">Tarjeta</option>
            </select>
          </div>
          <div>
            <label htmlFor="e-monto" className="block text-sm font-medium mb-1">{tipoVenta === 'CREDITO' ? 'Anticipo' : 'Recibe'}</label>
            <input id="e-monto" type="number" min={0} step="0.01" className="input-field" value={monto} onChange={(e) => setMonto(e.target.value)}
              placeholder={tipoVenta === 'CONTADO' ? estimado.toFixed(2) : '0.00'} required={tipoVenta === 'CONTADO'} />
          </div>
        </div>
        {tipoVenta === 'CREDITO' && (
          <p className="text-xs text-gray-500">Crédito disponible: {money(Number(parada.cliente.limiteCredito) - Number(parada.cliente.saldoActual))}. Si se pasa, se pide el PIN de un supervisor.</p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="e-recibio" className="block text-sm font-medium mb-1">Recibió</label>
            <input id="e-recibio" className="input-field" value={recibio} onChange={(e) => setRecibio(e.target.value)} maxLength={150} placeholder="Nombre de quien firma" />
          </div>
          <div>
            <label htmlFor="e-notas" className="block text-sm font-medium mb-1">Notas</label>
            <input id="e-notas" className="input-field" value={notas} onChange={(e) => setNotas(e.target.value)} />
          </div>
        </div>
        <button type="submit" className="btn-primary w-full" disabled={entregar.isPending}>Registrar entrega</button>
      </form>
      {pin.modal}
    </Modal>
  );
}

function NoEntregado({ rutaId, parada, onClose, onListo }: { rutaId: number; parada: any; onClose: () => void; onListo: () => void }) {
  const [motivoId, setMotivoId] = useState<number | ''>('');
  const [nota, setNota] = useState('');
  const { data: motivos } = useQuery({ queryKey: ['motivos', 'NO_ENTREGA'], queryFn: () => motivosApi.list('NO_ENTREGA').then((r) => r.data) });
  const guardar = useMutation({
    mutationFn: () => rutasApi.noEntregado(rutaId, parada.id, { motivoId: motivoId || undefined, motivo: nota || undefined }),
    onSuccess: () => { toast.success('Parada marcada como no entregada'); onListo(); },
    onError: (err) => toast.error(errorMsg(err, 'No se pudo guardar')),
  });
  return (
    <Modal titulo={`No se entregó a ${nombreCliente(parada.cliente)}`} onClose={onClose} ancho="max-w-sm">
      <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }} className="space-y-3">
        <p className="text-sm text-gray-600 flex items-center gap-1"><Undo2 className="w-4 h-4" /> La mercancía se queda en la camioneta y regresa al cerrar la ruta.</p>
        <div>
          <label htmlFor="ne-motivo" className="block text-sm font-medium mb-1">Motivo</label>
          <select id="ne-motivo" className="input-field" value={motivoId} onChange={(e) => setMotivoId(Number(e.target.value) || '')} required={!nota}>
            <option value="">Elige…</option>
            {motivos?.map((m: any) => <option key={m.id} value={m.id}>{m.descripcion}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ne-nota" className="block text-sm font-medium mb-1">Nota</label>
          <input id="ne-nota" className="input-field" value={nota} onChange={(e) => setNota(e.target.value)} />
        </div>
        <button type="submit" className="btn-primary w-full" disabled={guardar.isPending}>Guardar</button>
      </form>
    </Modal>
  );
}
