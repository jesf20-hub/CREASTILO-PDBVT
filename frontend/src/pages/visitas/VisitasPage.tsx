import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, Plus, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { motivosApi, usersApi, visitasApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';

const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const DIAS_LARGOS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const hoy = () => new Date().toLocaleDateString('en-CA');
const errorMsg = (err: any, def: string) => err?.response?.data?.message || def;
const nombreCliente = (c: any) => c?.nombreComercial || c?.razonSocial || c?.codigo || '';
const money = (n: number | string) => `$${Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function useVendedores() {
  return useQuery({
    queryKey: ['usuarios-activos'],
    queryFn: () => usersApi.list({ limit: 200 }).then((r: any) => (Array.isArray(r.data) ? r.data : r.data?.data || []).filter((u: any) => u.estatus === 'ACTIVO')),
  });
}

function SelectorVendedor({ id, value, onChange, todos = false }: { id: string; value: number | ''; onChange: (v: number | '') => void; todos?: boolean }) {
  const { data } = useVendedores();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium mb-1">Vendedor</label>
      <select id={id} className="input-field" value={value} onChange={(e) => onChange(Number(e.target.value) || '')}>
        {todos && <option value="">Todos</option>}
        {data?.map((u: any) => <option key={u.id} value={u.id}>{u.nombre} {u.apellidos}</option>)}
      </select>
    </div>
  );
}

/** Visitas del vendedor (Fase 2, ADR-012): agenda del día, cartera con días de visita y efectividad. */
export default function VisitasPage() {
  const [tab, setTab] = useState<'agenda' | 'cartera' | 'efectividad'>('agenda');
  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title flex items-center gap-2"><CalendarCheck className="w-6 h-6" /> Visitas</h1>
        <p className="text-sm text-gray-500">A quién visita cada vendedor cada día, qué pasó en cada visita y cuántas terminan en pedido.</p>
      </div>
      <div className="flex gap-2" role="tablist" aria-label="Sección">
        {([['agenda', 'Agenda del día'], ['cartera', 'Cartera'], ['efectividad', 'Efectividad']] as const).map(([k, t]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium ${tab === k ? 'bg-primary-600 text-white' : 'bg-gray-100 hover:bg-gray-200 dark:bg-gray-700'}`}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'agenda' && <Agenda />}
      {tab === 'cartera' && <Cartera />}
      {tab === 'efectividad' && <Efectividad />}
    </div>
  );
}

function Agenda() {
  const user = useAuthStore((s) => s.user);
  const qc = useQueryClient();
  const [vendedorId, setVendedorId] = useState<number | ''>(user?.id ?? '');
  const [fecha, setFecha] = useState(hoy());
  const [sinVenta, setSinVenta] = useState<any>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['visitas-agenda', vendedorId, fecha],
    queryFn: () => visitasApi.agenda(Number(vendedorId) || undefined, fecha).then((r) => r.data),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-end">
        <SelectorVendedor id="ag-vend" value={vendedorId} onChange={setVendedorId} />
        <div>
          <label htmlFor="ag-fecha" className="block text-sm font-medium mb-1">Fecha</label>
          <input id="ag-fecha" type="date" className="input-field" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </div>
        {data && <p className="text-sm text-gray-500 pb-2">Clientes que se visitan en {DIAS_LARGOS[data.dia - 1]}: {data.clientes.length}</p>}
      </div>

      <div className="card p-0">
        <table className="w-full">
          <thead className="border-b bg-gray-50 dark:bg-gray-700">
            <tr>{['#', 'Cliente', 'Dirección', 'Resultado', ''].map((h) => <th key={h} className="text-left px-4 py-3 text-sm font-medium text-gray-500">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && <tr><td colSpan={5} className="text-center py-8 text-gray-400">Cargando…</td></tr>}
            {!isLoading && !data?.clientes?.length && (
              <tr><td colSpan={5} className="text-center py-8 text-gray-400">No hay clientes para este día. Asígnalos en la pestaña Cartera.</td></tr>
            )}
            {data?.clientes?.map((c: any, i: number) => (
              <tr key={c.id}>
                <td className="px-4 py-3 text-sm text-gray-500">{c.ordenVisita ?? i + 1}</td>
                <td className="px-4 py-3 text-sm font-medium">{nombreCliente(c)}<span className="block text-xs text-gray-500">{c.contactoTelefono}</span></td>
                <td className="px-4 py-3 text-sm text-gray-600">{[c.direccion, c.colonia].filter(Boolean).join(', ')}</td>
                <td className="px-4 py-3 text-sm">
                  {!c.visita && <span className="badge-gray">Sin visitar</span>}
                  {c.visita?.pedido && <span className="badge-success">Pedido {c.visita.pedido.folio} · {money(c.visita.pedido.total)}</span>}
                  {c.visita && !c.visita.pedido && <span className="badge-warning">Sin venta: {c.visita.motivo}</span>}
                  {c.visita?.notas && <span className="block text-xs text-gray-500">{c.visita.notas}</span>}
                </td>
                <td className="px-4 py-3 text-right">
                  {!c.visita?.pedido && <button className="text-sm text-primary-600" onClick={() => setSinVenta(c)}>{c.visita ? 'Cambiar motivo' : 'Sin venta'}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">Al levantar un pedido en Pedidos, la visita de ese día queda como “con pedido” sola.</p>

      {sinVenta && (
        <SinVenta cliente={sinVenta} vendedorId={Number(vendedorId)} fecha={fecha}
          onClose={() => setSinVenta(null)}
          onListo={() => { setSinVenta(null); qc.invalidateQueries({ queryKey: ['visitas-agenda'] }); }} />
      )}
    </div>
  );
}

function SinVenta({ cliente, vendedorId, fecha, onClose, onListo }: { cliente: any; vendedorId: number; fecha: string; onClose: () => void; onListo: () => void }) {
  const [motivoId, setMotivoId] = useState<number | ''>(cliente.visita?.motivoId ?? '');
  const [notas, setNotas] = useState(cliente.visita?.notas ?? '');
  const { data: motivos } = useQuery({ queryKey: ['motivos', 'VISITA'], queryFn: () => motivosApi.list('VISITA').then((r) => r.data) });
  const guardar = useMutation({
    mutationFn: () => visitasApi.sinVenta({ clienteId: cliente.id, vendedorId, fecha, motivoId: Number(motivoId), notas: notas || undefined }),
    onSuccess: () => { toast.success('Visita registrada'); onListo(); },
    onError: (err) => toast.error(errorMsg(err, 'No se pudo guardar')),
  });
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Visita sin venta">
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-semibold">Sin venta en {nombreCliente(cliente)}</h3>
          <button onClick={onClose} aria-label="Cerrar"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }} className="space-y-3">
          <div>
            <label htmlFor="sv-motivo" className="block text-sm font-medium mb-1">Motivo</label>
            <select id="sv-motivo" className="input-field" value={motivoId} onChange={(e) => setMotivoId(Number(e.target.value) || '')} required>
              <option value="">Elige…</option>
              {motivos?.map((m: any) => <option key={m.id} value={m.id}>{m.descripcion}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="sv-notas" className="block text-sm font-medium mb-1">Notas</label>
            <input id="sv-notas" className="input-field" value={notas} onChange={(e) => setNotas(e.target.value)} />
          </div>
          <button type="submit" className="btn-primary w-full" disabled={guardar.isPending}>Guardar</button>
        </form>
      </div>
    </div>
  );
}

function Cartera() {
  const user = useAuthStore((s) => s.user);
  const qc = useQueryClient();
  const [vendedorId, setVendedorId] = useState<number | ''>(user?.id ?? '');
  const [agregar, setAgregar] = useState<number | ''>('');
  const { data: clientes, isLoading } = useQuery({
    queryKey: ['visitas-cartera', vendedorId],
    queryFn: () => visitasApi.cartera(Number(vendedorId)).then((r) => r.data),
    enabled: !!vendedorId,
  });
  const { data: libres } = useQuery({
    queryKey: ['visitas-cartera', 'libres'],
    queryFn: () => visitasApi.cartera(undefined, true).then((r) => r.data),
  });
  const guardar = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => visitasApi.asignar(id, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['visitas-cartera'] }),
    onError: (err) => toast.error(errorMsg(err, 'No se pudo guardar')),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-end">
        <SelectorVendedor id="ca-vend" value={vendedorId} onChange={setVendedorId} />
        <form className="flex gap-2 items-end" onSubmit={(e) => {
          e.preventDefault();
          if (agregar && vendedorId) guardar.mutate({ id: Number(agregar), data: { vendedorId, dias: [1] } }, { onSuccess: () => setAgregar('') });
        }}>
          <div>
            <label htmlFor="ca-add" className="block text-sm font-medium mb-1">Agregar cliente sin vendedor</label>
            <select id="ca-add" className="input-field" value={agregar} onChange={(e) => setAgregar(Number(e.target.value) || '')}>
              <option value="">Elige…</option>
              {libres?.map((c: any) => <option key={c.id} value={c.id}>{nombreCliente(c)}</option>)}
            </select>
          </div>
          <button type="submit" className="btn-secondary flex items-center gap-1" disabled={!agregar}><Plus className="w-4 h-4" /> Agregar</button>
        </form>
      </div>

      <div className="card p-0">
        <table className="w-full">
          <thead className="border-b bg-gray-50 dark:bg-gray-700">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500 w-24">Orden</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Cliente</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Días de visita</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && <tr><td colSpan={4} className="text-center py-8 text-gray-400">Cargando…</td></tr>}
            {!isLoading && !clientes?.length && <tr><td colSpan={4} className="text-center py-8 text-gray-400">Este vendedor no tiene clientes asignados.</td></tr>}
            {clientes?.map((c: any) => <FilaCartera key={c.id} cliente={c} onGuardar={(data) => guardar.mutate({ id: c.id, data })} />)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function FilaCartera({ cliente, onGuardar }: { cliente: any; onGuardar: (data: any) => void }) {
  const [orden, setOrden] = useState(cliente.ordenVisita ?? '');
  useEffect(() => setOrden(cliente.ordenVisita ?? ''), [cliente.ordenVisita]);
  const alternarDia = (d: number) => {
    const dias = cliente.dias.includes(d) ? cliente.dias.filter((x: number) => x !== d) : [...cliente.dias, d];
    onGuardar({ dias });
  };
  return (
    <tr>
      <td className="px-4 py-2">
        <input type="number" min={0} className="input-field py-1 w-20" aria-label={`Orden de visita de ${nombreCliente(cliente)}`} value={orden}
          onChange={(e) => setOrden(e.target.value)}
          onBlur={() => { if (String(orden) !== String(cliente.ordenVisita ?? '')) onGuardar({ ordenVisita: orden === '' ? null : Number(orden) }); }} />
      </td>
      <td className="px-4 py-2 text-sm">{nombreCliente(cliente)}<span className="block text-xs text-gray-500">{cliente.colonia}</span></td>
      <td className="px-4 py-2">
        <div className="flex gap-1" role="group" aria-label={`Días de visita de ${nombreCliente(cliente)}`}>
          {DIAS.map((d, i) => (
            <button key={i} type="button" aria-pressed={cliente.dias.includes(i + 1)} title={DIAS_LARGOS[i]} aria-label={DIAS_LARGOS[i]} onClick={() => alternarDia(i + 1)}
              className={`w-8 h-8 rounded-full text-xs font-medium ${cliente.dias.includes(i + 1) ? 'bg-primary-600 text-white' : 'bg-gray-100 dark:bg-gray-700'}`}>
              {d}
            </button>
          ))}
        </div>
      </td>
      <td className="px-4 py-2 text-right">
        <button className="text-sm text-red-600" onClick={() => onGuardar({ vendedorId: null })}>Quitar</button>
      </td>
    </tr>
  );
}

function Efectividad() {
  const [vendedorId, setVendedorId] = useState<number | ''>('');
  const d = new Date();
  const [desde, setDesde] = useState(new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString('en-CA'));
  const [hasta, setHasta] = useState(hoy());
  const { data, isLoading } = useQuery({
    queryKey: ['visitas-resumen', vendedorId, desde, hasta],
    queryFn: () => visitasApi.resumen({ vendedorId: Number(vendedorId) || undefined, desde, hasta }).then((r) => r.data),
  });
  const tarjetas = data ? [
    ['Planeadas', data.planeadas], ['Visitadas', data.visitadas], ['Con pedido', data.conPedido], ['Sin venta', data.sinVenta],
    ['Efectividad', `${data.efectividad}%`], ['Cobertura', `${data.cobertura}%`],
  ] : [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-end">
        <SelectorVendedor id="ef-vend" value={vendedorId} onChange={setVendedorId} todos />
        <div>
          <label htmlFor="ef-desde" className="block text-sm font-medium mb-1">Desde</label>
          <input id="ef-desde" type="date" className="input-field" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </div>
        <div>
          <label htmlFor="ef-hasta" className="block text-sm font-medium mb-1">Hasta</label>
          <input id="ef-hasta" type="date" className="input-field" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </div>
      </div>
      {isLoading && <p className="text-gray-400">Cargando…</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            {tarjetas.map(([t, v]) => <div key={t as string} className="card"><p className="text-sm text-gray-500">{t}</p><p className="text-2xl font-semibold">{v}</p></div>)}
          </div>
          <p className="text-xs text-gray-500">Efectividad: visitas que terminaron en pedido. Cobertura: visitas hechas contra las que tocaban según los días de cada cliente.</p>
          {!!data.motivos.length && (
            <div className="card">
              <p className="font-medium mb-2">Motivos de las visitas sin venta</p>
              <ul className="text-sm divide-y">
                {data.motivos.map((m: any) => <li key={m.motivo} className="flex justify-between py-1"><span>{m.motivo}</span><b>{m.total}</b></li>)}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
