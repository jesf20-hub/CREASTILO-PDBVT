import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { mermasApi, motivosApi, productsApi, warehousesApi } from '@/services/api';

const money = (n: number | string) => `$${Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n: number | string) => Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 3 });
const errorMsg = (err: any, def: string) => err?.response?.data?.message || def;
const iso = (d: Date) => d.toLocaleDateString('en-CA');
const inicioMes = () => { const d = new Date(); return iso(new Date(d.getFullYear(), d.getMonth(), 1)); };

function Modal({ titulo, onClose, children }: { titulo: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white dark:bg-gray-800 rounded-xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={titulo}>
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-semibold text-lg">{titulo}</h3>
          <button onClick={onClose} aria-label="Cerrar"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Mermas con motivo y costo (Fase 2, ADR-012). No se borran: se cancelan y el producto regresa a su lote. */
export default function MermasPage() {
  const qc = useQueryClient();
  const [desde, setDesde] = useState(inicioMes());
  const [hasta, setHasta] = useState(iso(new Date()));
  const [page, setPage] = useState(1);
  // ?nueva=1 abre el formulario (atajo Shift+F8 del punto de venta, ADR-015).
  const [params] = useSearchParams();
  const [nueva, setNueva] = useState(() => params.get('nueva') === '1');
  const [cancelando, setCancelando] = useState<any>(null);
  const [razon, setRazon] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['mermas', desde, hasta, page],
    queryFn: () => mermasApi.list({ desde, hasta, page }).then((r) => r.data),
  });
  const { data: reporte } = useQuery({
    queryKey: ['mermas-reporte', desde, hasta],
    queryFn: () => mermasApi.reporte({ desde, hasta }).then((r) => r.data),
  });
  const refrescar = () => { qc.invalidateQueries({ queryKey: ['mermas'] }); qc.invalidateQueries({ queryKey: ['mermas-reporte'] }); qc.invalidateQueries({ queryKey: ['inventory'] }); };

  const cancelar = useMutation({
    mutationFn: () => mermasApi.cancelar(cancelando.id, razon),
    onSuccess: () => { toast.success('Merma cancelada: el producto regresó al inventario'); setCancelando(null); setRazon(''); refrescar(); },
    onError: (err) => toast.error(errorMsg(err, 'No se pudo cancelar')),
  });

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <div>
          <h1 className="page-title flex items-center gap-2"><Trash2 className="w-6 h-6" /> Mermas</h1>
          <p className="text-sm text-gray-500">Producto que se pierde, con su motivo y lo que costó.</p>
        </div>
        <button onClick={() => setNueva(true)} className="btn-primary flex items-center gap-2"><Plus className="w-4 h-4" /> Registrar merma</button>
      </div>

      <div className="flex flex-wrap gap-3 items-end">
        <div>
          <label htmlFor="m-desde" className="block text-sm font-medium mb-1">Desde</label>
          <input id="m-desde" type="date" className="input-field" value={desde} onChange={(e) => { setDesde(e.target.value); setPage(1); }} />
        </div>
        <div>
          <label htmlFor="m-hasta" className="block text-sm font-medium mb-1">Hasta</label>
          <input id="m-hasta" type="date" className="input-field" value={hasta} onChange={(e) => { setHasta(e.target.value); setPage(1); }} />
        </div>
      </div>

      {reporte && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="card"><p className="text-sm text-gray-500">Costo de la merma</p><p className="text-2xl font-semibold">{money(reporte.total)}</p></div>
          <div className="card"><p className="text-sm text-gray-500">Se podía evitar</p><p className="text-2xl font-semibold text-amber-700">{money(reporte.evitable)}</p></div>
          <div className="card"><p className="text-sm text-gray-500">No evitable</p><p className="text-2xl font-semibold">{money(reporte.noEvitable)}</p></div>
          {!!reporte.porMotivo.length && (
            <div className="card md:col-span-3">
              <p className="font-medium mb-2">Por motivo</p>
              <table className="w-full text-sm">
                <thead className="text-xs text-gray-500"><tr><th className="text-left font-normal">Motivo</th><th className="text-right font-normal">Registros</th><th className="text-right font-normal">Piezas</th><th className="text-right font-normal">Costo</th><th className="text-right font-normal">%</th></tr></thead>
                <tbody className="divide-y">
                  {reporte.porMotivo.map((m: any) => (
                    <tr key={m.motivoId}>
                      <td className="py-1">{m.motivo} {!m.evitable && <span className="badge-gray ml-1">no evitable</span>}</td>
                      <td className="text-right">{m.registros}</td>
                      <td className="text-right">{num(m.cantidad)}</td>
                      <td className="text-right">{money(m.costo)}</td>
                      <td className="text-right">{reporte.total > 0 ? Math.round((m.costo / reporte.total) * 100) : 0}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="card p-0">
        <table className="w-full">
          <thead className="border-b bg-gray-50 dark:bg-gray-700">
            <tr>
              {['Folio', 'Fecha', 'Producto', 'Almacén', 'Cantidad', 'Costo', 'Motivo', 'Estatus', ''].map((h) => (
                <th key={h} className="text-left px-4 py-3 text-sm font-medium text-gray-500">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && <tr><td colSpan={9} className="text-center py-8 text-gray-400">Cargando…</td></tr>}
            {!isLoading && !data?.data?.length && <tr><td colSpan={9} className="text-center py-8 text-gray-400">No hay mermas en estas fechas</td></tr>}
            {data?.data?.map((m: any) => (
              <tr key={m.id} className={m.estatus === 'CANCELADA' ? 'text-gray-400' : ''}>
                <td className="px-4 py-3 text-sm font-mono">{m.folio}</td>
                <td className="px-4 py-3 text-sm">{new Date(m.fecha).toLocaleDateString('es-MX')}</td>
                <td className="px-4 py-3 text-sm">{m.producto.descripcionCorta}</td>
                <td className="px-4 py-3 text-sm">{m.almacen.nombre}</td>
                <td className="px-4 py-3 text-sm text-right">{num(m.cantidad)}</td>
                <td className="px-4 py-3 text-sm text-right">{money(m.costoTotal)}</td>
                <td className="px-4 py-3 text-sm">{m.motivo?.descripcion}{m.notas ? `: ${m.notas}` : ''}</td>
                <td className="px-4 py-3">
                  <span className={m.estatus === 'CANCELADA' ? 'badge-danger' : 'badge-success'}>{m.estatus === 'CANCELADA' ? 'Cancelada' : 'Activa'}</span>
                  {m.motivoCancelacion && <span className="block text-xs">{m.motivoCancelacion}</span>}
                </td>
                <td className="px-4 py-3 text-right">
                  {m.estatus === 'ACTIVA' && <button className="text-red-600 text-sm" onClick={() => setCancelando(m)}>Cancelar</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data?.totalPages > 1 && (
        <div className="flex justify-center gap-2">
          <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
          <span className="text-sm self-center">Página {page} de {data.totalPages}</span>
          <button className="btn-secondary" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>Siguiente</button>
        </div>
      )}

      {nueva && <NuevaMerma onClose={() => setNueva(false)} onListo={() => { setNueva(false); refrescar(); }} />}
      {cancelando && (
        <Modal titulo={`Cancelar ${cancelando.folio}`} onClose={() => setCancelando(null)}>
          <form onSubmit={(e) => { e.preventDefault(); cancelar.mutate(); }}>
            <p className="text-sm text-gray-600 mb-3">El producto regresa a {cancelando.almacen.nombre}, a los mismos lotes de donde salió.</p>
            <label htmlFor="m-razon" className="block text-sm font-medium mb-1">Motivo</label>
            <input id="m-razon" className="input-field mb-4" value={razon} onChange={(e) => setRazon(e.target.value)} required autoFocus />
            <button type="submit" className="btn-danger w-full" disabled={cancelar.isPending}>Cancelar merma</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function NuevaMerma({ onClose, onListo }: { onClose: () => void; onListo: () => void }) {
  const [busqueda, setBusqueda] = useState('');
  const [producto, setProducto] = useState<any>(null);
  const [almacenId, setAlmacenId] = useState<number | ''>('');
  const [cantidad, setCantidad] = useState('');
  const [motivoId, setMotivoId] = useState<number | ''>('');
  const [notas, setNotas] = useState('');

  const { data: almacenes } = useQuery({ queryKey: ['warehouses'], queryFn: () => warehousesApi.list().then((r) => r.data) });
  const { data: motivos } = useQuery({ queryKey: ['motivos', 'MERMA'], queryFn: () => motivosApi.list('MERMA').then((r) => r.data) });
  const { data: productos } = useQuery({
    queryKey: ['productos-merma', busqueda],
    queryFn: () => productsApi.list({ search: busqueda, limit: 8 }).then((r) => r.data?.data ?? r.data),
    enabled: busqueda.length > 1 && !producto,
  });

  // Costo estimado antes de guardar, de los lotes de los que saldría (ADR-015).
  const cant = Number(cantidad);
  const { data: estimado } = useQuery({
    queryKey: ['merma-estimar', producto?.id, almacenId, cant],
    queryFn: () => mermasApi.estimar({ productoId: producto.id, almacenId: Number(almacenId), cantidad: cant }).then((r) => r.data),
    enabled: !!producto && !!almacenId && cant > 0,
  });

  const guardar = useMutation({
    mutationFn: () => mermasApi.create({ productoId: producto.id, almacenId: Number(almacenId), cantidad: Number(cantidad), motivoId: Number(motivoId), notas: notas || undefined }),
    onSuccess: (r) => { toast.success(`Merma ${r.data.folio} registrada: ${money(r.data.costoTotal)}`); onListo(); },
    onError: (err) => toast.error(errorMsg(err, 'No se pudo registrar')),
  });

  return (
    <Modal titulo="Registrar merma" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }} className="space-y-3">
        <div className="relative">
          <label htmlFor="nm-prod" className="block text-sm font-medium mb-1">Producto</label>
          {producto ? (
            <div className="flex justify-between items-center input-field">
              <span>{producto.descripcionCorta}</span>
              <button type="button" className="text-sm text-primary-600" onClick={() => { setProducto(null); setBusqueda(''); }}>Cambiar</button>
            </div>
          ) : (
            <input id="nm-prod" className="input-field" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre o código" autoComplete="off" required />
          )}
          {!producto && busqueda.length > 1 && !!productos?.length && (
            <ul className="absolute z-10 bg-white dark:bg-gray-800 border rounded-lg shadow w-full mt-1 max-h-56 overflow-y-auto">
              {productos.map((p: any) => (
                <li key={p.id}><button type="button" className="w-full text-left px-3 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-700" onClick={() => setProducto(p)}>{p.descripcionCorta} <span className="text-gray-500 text-xs">{p.codigoInterno}</span></button></li>
              ))}
            </ul>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="nm-alm" className="block text-sm font-medium mb-1">Almacén</label>
            <select id="nm-alm" className="input-field" value={almacenId} onChange={(e) => setAlmacenId(Number(e.target.value) || '')} required>
              <option value="">Elige…</option>
              {(almacenes || []).filter((a: any) => a.activo !== false).map((a: any) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="nm-cant" className="block text-sm font-medium mb-1">Cantidad</label>
            <input id="nm-cant" type="number" min={0.001} step="any" className="input-field" value={cantidad} onChange={(e) => setCantidad(e.target.value)} required />
          </div>
        </div>
        <div>
          <label htmlFor="nm-motivo" className="block text-sm font-medium mb-1">Motivo</label>
          <select id="nm-motivo" className="input-field" value={motivoId} onChange={(e) => setMotivoId(Number(e.target.value) || '')} required>
            <option value="">Elige…</option>
            {motivos?.map((m: any) => <option key={m.id} value={m.id}>{m.descripcion}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="nm-notas" className="block text-sm font-medium mb-1">Notas</label>
          <input id="nm-notas" className="input-field" value={notas} onChange={(e) => setNotas(e.target.value)} />
        </div>
        {estimado && (
          <div className={`rounded-lg p-3 text-sm ${estimado.alcanza ? 'bg-gray-50 dark:bg-gray-700/50' : 'bg-red-50 text-red-700'}`} aria-live="polite">
            {estimado.alcanza ? (
              <>
                <p>Costo estimado: <b>{money(estimado.costo)}</b></p>
                <p className="text-xs text-gray-500">
                  {estimado.porciones.map((p: any) => `${p.numeroLote ? 'Lote ' + p.numeroLote : 'Sin lote'}: ${p.cantidad} × ${money(p.costo)}`).join(' · ')}
                </p>
              </>
            ) : (
              <p>Solo hay {estimado.disponible} en ese almacén.</p>
            )}
          </div>
        )}
        <button type="submit" className="btn-primary w-full" disabled={!producto || guardar.isPending || (estimado && !estimado.alcanza)}>Registrar</button>
      </form>
    </Modal>
  );
}
