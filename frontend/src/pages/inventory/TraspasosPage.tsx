import { Fragment, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, PackageCheck, Plus, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { motivosApi, productsApi, traspasosApi, warehousesApi } from '@/services/api';

const money = (n: number | string) => `$${Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n: number | string) => Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 3 });
const errorMsg = (err: any, def: string) => err?.response?.data?.message || def;

const ESTATUS: Record<string, { texto: string; clase: string }> = {
  ENVIADO: { texto: 'En camino', clase: 'badge-info' },
  RECIBIDO: { texto: 'Recibido', clase: 'badge-success' },
  RECIBIDO_CON_FALTANTE: { texto: 'Recibido con faltante', clase: 'badge-warning' },
  CANCELADO: { texto: 'Cancelado', clase: 'badge-danger' },
};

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

/**
 * Traspasos con envío y recepción (Fase 2, ADR-012): sale del origen al enviar y
 * entra al destino solo con lo que de verdad llegó; la diferencia queda como faltante
 * y como merma del destino (Fase 5, ADR-015).
 */
export default function TraspasosPage() {
  const qc = useQueryClient();
  const [estatus, setEstatus] = useState('');
  const [page, setPage] = useState(1);
  const [nuevo, setNuevo] = useState(false);
  const [recibiendo, setRecibiendo] = useState<any>(null);
  const [cancelando, setCancelando] = useState<any>(null);
  const [motivoCancel, setMotivoCancel] = useState('');
  const [abierto, setAbierto] = useState<number | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['traspasos', estatus, page],
    queryFn: () => traspasosApi.list({ estatus: estatus || undefined, page }).then((r) => r.data),
  });
  const refrescar = () => { qc.invalidateQueries({ queryKey: ['traspasos'] }); qc.invalidateQueries({ queryKey: ['inventory'] }); };

  const cancelar = useMutation({
    mutationFn: () => traspasosApi.cancelar(cancelando.id, motivoCancel),
    onSuccess: () => { toast.success('Traspaso cancelado: la mercancía regresó al origen'); setCancelando(null); setMotivoCancel(''); refrescar(); },
    onError: (err) => toast.error(errorMsg(err, 'No se pudo cancelar')),
  });

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <div>
          <h1 className="page-title flex items-center gap-2"><ArrowRightLeft className="w-6 h-6" /> Traspasos</h1>
          <p className="text-sm text-gray-500">Envía mercancía entre almacenes; el que recibe captura lo que de verdad llegó.</p>
        </div>
        <button onClick={() => setNuevo(true)} className="btn-primary flex items-center gap-2"><Plus className="w-4 h-4" /> Nuevo envío</button>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Estatus del traspaso">
        {[['', 'Todos'], ...Object.entries(ESTATUS).map(([k, v]) => [k, v.texto])].map(([k, t]) => (
          <button key={k} role="tab" aria-selected={estatus === k} onClick={() => { setEstatus(k); setPage(1); }}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium ${estatus === k ? 'bg-primary-600 text-white' : 'bg-gray-100 hover:bg-gray-200 dark:bg-gray-700'}`}>
            {t}
          </button>
        ))}
      </div>

      <div className="card p-0">
        <table className="w-full">
          <thead className="border-b bg-gray-50 dark:bg-gray-700">
            <tr>
              {['Folio', 'Fecha', 'De', 'A', 'Productos', 'Valor', 'Estatus', ''].map((h) => (
                <th key={h} className="text-left px-4 py-3 text-sm font-medium text-gray-500">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && <tr><td colSpan={8} className="text-center py-8 text-gray-400">Cargando…</td></tr>}
            {!isLoading && !data?.data?.length && <tr><td colSpan={8} className="text-center py-8 text-gray-400">No hay traspasos</td></tr>}
            {data?.data?.map((t: any) => (
              <Fragment key={t.id}>
                <tr className="hover:bg-gray-50 dark:hover:bg-gray-700">
                  <td className="px-4 py-3 text-sm font-mono">
                    <button className="text-primary-600 hover:underline" onClick={() => setAbierto(abierto === t.id ? null : t.id)} aria-expanded={abierto === t.id}>{t.folio}</button>
                  </td>
                  <td className="px-4 py-3 text-sm">{new Date(t.enviadoAt).toLocaleDateString('es-MX')}</td>
                  <td className="px-4 py-3 text-sm">{t.origen.nombre}</td>
                  <td className="px-4 py-3 text-sm">{t.destino.nombre}</td>
                  <td className="px-4 py-3 text-sm">{t.detalles.length}</td>
                  <td className="px-4 py-3 text-sm">
                    {money(t.valorEnviado)}
                    {t.valorFaltante > 0 && <span className="block text-xs text-amber-700">Faltó {money(t.valorFaltante)}</span>}
                  </td>
                  <td className="px-4 py-3"><span className={ESTATUS[t.estatus]?.clase}>{ESTATUS[t.estatus]?.texto ?? t.estatus}</span></td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    {t.estatus === 'ENVIADO' && (
                      <>
                        <button className="text-primary-600 text-sm inline-flex items-center gap-1" onClick={() => setRecibiendo(t)}><PackageCheck className="w-4 h-4" /> Recibir</button>
                        <button className="text-red-600 text-sm" onClick={() => setCancelando(t)}>Cancelar</button>
                      </>
                    )}
                  </td>
                </tr>
                {abierto === t.id && (
                  <tr className="bg-gray-50 dark:bg-gray-900">
                    <td colSpan={8} className="px-6 py-3">
                      <table className="w-full text-sm">
                        <thead className="text-xs text-gray-500"><tr><th className="text-left font-normal">Producto</th><th className="text-right font-normal">Enviado</th><th className="text-right font-normal">Recibido</th><th className="text-right font-normal">Costo</th><th className="text-left font-normal pl-4">Lotes</th></tr></thead>
                        <tbody>
                          {t.detalles.map((d: any) => (
                            <tr key={d.id}>
                              <td>{d.producto.descripcionCorta}</td>
                              <td className="text-right">{num(d.cantidadEnviada)}</td>
                              <td className={`text-right ${d.cantidadRecibida != null && Number(d.cantidadRecibida) < Number(d.cantidadEnviada) ? 'text-amber-700 font-medium' : ''}`}>{d.cantidadRecibida == null ? '—' : num(d.cantidadRecibida)}</td>
                              <td className="text-right">{money(d.costoUnitario)}</td>
                              <td className="pl-4 text-xs text-gray-500">{(d.porciones || []).map((p: any) => `${p.numeroLote ?? 'sin lote'} (${num(p.cantidad)})`).join(', ')}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {t.notas && <p className="text-xs text-gray-600 mt-2">Envío: {t.notas}</p>}
                      {t.notasRecepcion && <p className="text-xs text-gray-600">Recepción: {t.notasRecepcion}</p>}
                      {t.motivoCancelacion && <p className="text-xs text-red-700">Cancelado: {t.motivoCancelacion}</p>}
                    </td>
                  </tr>
                )}
              </Fragment>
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

      {nuevo && <NuevoEnvio onClose={() => setNuevo(false)} onListo={() => { setNuevo(false); refrescar(); }} />}
      {recibiendo && <Recibir traspaso={recibiendo} onClose={() => setRecibiendo(null)} onListo={() => { setRecibiendo(null); refrescar(); }} />}
      {cancelando && (
        <Modal titulo={`Cancelar ${cancelando.folio}`} onClose={() => setCancelando(null)} ancho="max-w-sm">
          <form onSubmit={(e) => { e.preventDefault(); cancelar.mutate(); }}>
            <p className="text-sm text-gray-600 mb-3">La mercancía regresa a {cancelando.origen.nombre}, a sus mismos lotes.</p>
            <label htmlFor="t-cancel" className="block text-sm font-medium mb-1">Motivo</label>
            <input id="t-cancel" className="input-field mb-4" value={motivoCancel} onChange={(e) => setMotivoCancel(e.target.value)} required autoFocus />
            <button type="submit" className="btn-danger w-full" disabled={cancelar.isPending}>Cancelar traspaso</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function NuevoEnvio({ onClose, onListo }: { onClose: () => void; onListo: () => void }) {
  const [origen, setOrigen] = useState<number | ''>('');
  const [destino, setDestino] = useState<number | ''>('');
  const [motivoId, setMotivoId] = useState<number | ''>('');
  const [notas, setNotas] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [items, setItems] = useState<{ productoId: number; nombre: string; cantidad: string }[]>([]);

  const { data: almacenes } = useQuery({ queryKey: ['warehouses'], queryFn: () => warehousesApi.list().then((r) => r.data) });
  const bodegas = (almacenes || []).filter((a: any) => a.tipo !== 'VEHICULO' && a.activo !== false);
  const { data: motivos } = useQuery({ queryKey: ['motivos', 'TRASPASO'], queryFn: () => motivosApi.list('TRASPASO').then((r) => r.data) });
  const { data: productos } = useQuery({
    queryKey: ['productos-traspaso', busqueda],
    queryFn: () => productsApi.list({ search: busqueda, limit: 8 }).then((r) => r.data?.data ?? r.data),
    enabled: busqueda.length > 1,
  });

  const enviar = useMutation({
    mutationFn: () => traspasosApi.enviar({
      almacenOrigenId: origen, almacenDestinoId: destino, motivoId: motivoId || undefined, notas: notas || undefined,
      items: items.map((i) => ({ productoId: i.productoId, cantidad: Number(i.cantidad) })),
    }),
    onSuccess: (r) => { toast.success(`Traspaso ${r.data.folio} enviado`); onListo(); },
    onError: (err) => toast.error(errorMsg(err, 'No se pudo enviar')),
  });

  const agregar = (p: any) => {
    if (!items.some((i) => i.productoId === p.id)) setItems([...items, { productoId: p.id, nombre: p.descripcionCorta, cantidad: '1' }]);
    setBusqueda('');
  };

  return (
    <Modal titulo="Nuevo envío" onClose={onClose} ancho="max-w-2xl">
      <form onSubmit={(e) => { e.preventDefault(); enviar.mutate(); }} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="t-origen" className="block text-sm font-medium mb-1">Sale de</label>
            <select id="t-origen" className="input-field" value={origen} onChange={(e) => setOrigen(Number(e.target.value) || '')} required>
              <option value="">Elige…</option>
              {bodegas.map((a: any) => <option key={a.id} value={a.id}>{a.nombre}{a.sucursal ? ` · ${a.sucursal.nombre}` : ''}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="t-destino" className="block text-sm font-medium mb-1">Va a</label>
            <select id="t-destino" className="input-field" value={destino} onChange={(e) => setDestino(Number(e.target.value) || '')} required>
              <option value="">Elige…</option>
              {bodegas.filter((a: any) => a.id !== origen).map((a: any) => <option key={a.id} value={a.id}>{a.nombre}{a.sucursal ? ` · ${a.sucursal.nombre}` : ''}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="t-motivo" className="block text-sm font-medium mb-1">Motivo</label>
            <select id="t-motivo" className="input-field" value={motivoId} onChange={(e) => setMotivoId(Number(e.target.value) || '')}>
              <option value="">—</option>
              {motivos?.map((m: any) => <option key={m.id} value={m.id}>{m.descripcion}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="t-notas" className="block text-sm font-medium mb-1">Notas</label>
            <input id="t-notas" className="input-field" value={notas} onChange={(e) => setNotas(e.target.value)} />
          </div>
        </div>

        <div className="relative">
          <label htmlFor="t-buscar" className="block text-sm font-medium mb-1">Agregar producto</label>
          <input id="t-buscar" className="input-field" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre o código" autoComplete="off" />
          {busqueda.length > 1 && !!productos?.length && (
            <ul className="absolute z-10 bg-white dark:bg-gray-800 border rounded-lg shadow w-full mt-1 max-h-56 overflow-y-auto">
              {productos.map((p: any) => (
                <li key={p.id}><button type="button" className="w-full text-left px-3 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-700" onClick={() => agregar(p)}>{p.descripcionCorta} <span className="text-gray-500 text-xs">{p.codigoInterno}</span></button></li>
              ))}
            </ul>
          )}
        </div>

        <table className="w-full text-sm">
          <tbody className="divide-y">
            {!items.length && <tr><td className="py-3 text-gray-400">Agrega los productos que se envían.</td></tr>}
            {items.map((i, idx) => (
              <tr key={i.productoId}>
                <td className="py-2">{i.nombre}</td>
                <td className="py-2 w-32">
                  <input type="number" min={0.001} step="any" className="input-field py-1 text-right" aria-label={`Cantidad de ${i.nombre}`} value={i.cantidad}
                    onChange={(e) => setItems(items.map((x, j) => (j === idx ? { ...x, cantidad: e.target.value } : x)))} required />
                </td>
                <td className="py-2 w-10 text-right">
                  <button type="button" aria-label={`Quitar ${i.nombre}`} onClick={() => setItems(items.filter((_, j) => j !== idx))} className="text-red-600 p-1"><Trash2 className="w-4 h-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn-primary" disabled={!items.length || enviar.isPending}>Enviar</button>
        </div>
      </form>
    </Modal>
  );
}

function Recibir({ traspaso, onClose, onListo }: { traspaso: any; onClose: () => void; onListo: () => void }) {
  const [cant, setCant] = useState<Record<number, string>>(() => Object.fromEntries(traspaso.detalles.map((d: any) => [d.id, String(Number(d.cantidadEnviada))])));
  const [notas, setNotas] = useState('');
  const [motivoFaltante, setMotivoFaltante] = useState<number | ''>('');
  const hayFaltante = traspaso.detalles.some((d: any) => (Number(cant[d.id]) || 0) < Number(d.cantidadEnviada));
  const { data: motivosMerma } = useQuery({ queryKey: ['motivos', 'MERMA'], queryFn: () => motivosApi.list('MERMA').then((r) => r.data), enabled: hayFaltante });
  const recibir = useMutation({
    mutationFn: () => traspasosApi.recibir(traspaso.id, {
      items: traspaso.detalles.map((d: any) => ({ detalleId: d.id, cantidad: Number(cant[d.id]) || 0 })),
      notas: notas || undefined,
      ...(hayFaltante && motivoFaltante ? { motivoFaltanteId: Number(motivoFaltante) } : {}),
    }),
    onSuccess: (r) => {
      toast.success(r.data.estatus === 'RECIBIDO' ? 'Recibido completo' : `Recibido con faltante de ${money(r.data.valorFaltante)}, registrado como merma`);
      onListo();
    },
    onError: (err) => toast.error(errorMsg(err, 'No se pudo recibir')),
  });
  return (
    <Modal titulo={`Recibir ${traspaso.folio}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); recibir.mutate(); }} className="space-y-4">
        <p className="text-sm text-gray-600">De {traspaso.origen.nombre} a {traspaso.destino.nombre}. Captura lo que de verdad llegó.</p>
        <table className="w-full text-sm">
          <thead className="text-xs text-gray-500"><tr><th className="text-left font-normal">Producto</th><th className="text-right font-normal">Enviado</th><th className="text-right font-normal w-28">Llegó</th></tr></thead>
          <tbody>
            {traspaso.detalles.map((d: any) => (
              <tr key={d.id}>
                <td>{d.producto.descripcionCorta}</td>
                <td className="text-right">{num(d.cantidadEnviada)}</td>
                <td className="text-right">
                  <input type="number" min={0} max={Number(d.cantidadEnviada)} step="any" className="input-field py-1 text-right" aria-label={`Cantidad que llegó de ${d.producto.descripcionCorta}`}
                    value={cant[d.id]} onChange={(e) => setCant({ ...cant, [d.id]: e.target.value })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div>
          <label htmlFor="rec-notas" className="block text-sm font-medium mb-1">Notas</label>
          <input id="rec-notas" className="input-field" value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej. llegó una caja dañada" />
        </div>
        {hayFaltante && (
          <div>
            <label htmlFor="rec-motivo" className="block text-sm font-medium mb-1">Motivo del faltante (queda como merma en {traspaso.destino.nombre})</label>
            <select id="rec-motivo" className="input-field" value={motivoFaltante} onChange={(e) => setMotivoFaltante(e.target.value ? Number(e.target.value) : '')}>
              <option value="">Automático: Faltante / robo</option>
              {motivosMerma?.map((m: any) => <option key={m.id} value={m.id}>{m.descripcion}</option>)}
            </select>
          </div>
        )}
        <button type="submit" className="btn-primary w-full" disabled={recibir.isPending}>Recibir</button>
      </form>
    </Modal>
  );
}
