import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Repeat2, Shuffle, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { productsApi, transformacionesApi, warehousesApi } from '@/services/api';

/**
 * Transformaciones (Fase 4, ADR-014): partir un bulto en kilos, reempacar, seleccionar o
 * armar un producto con otros. Las entradas salen por PEPS y su costo se reparte entre lo
 * que sale. Lo que se pierde no sale, así que el costo por unidad sube.
 */

const money = (n: number | string) => `$${Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n: number | string) => Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 3 });
const errorMsg = (err: any, def: string) => {
  const m = err?.response?.data?.message;
  return Array.isArray(m) ? m.join(', ') : m || def;
};
const iso = (d: Date) => d.toLocaleDateString('en-CA');
const inicioMes = () => { const d = new Date(); return iso(new Date(d.getFullYear(), d.getMonth(), 1)); };

type Prod = { id: number; descripcionCorta: string; codigoInterno: string; precioCompra?: number | string; esCompuesto?: boolean; unidad?: string };
type Linea = { producto: Prod; cantidad: string; participacion?: string; fechaCaducidad?: string };

function Modal({ titulo, onClose, children, ancho = 'max-w-md' }: { titulo: string; onClose: () => void; children: React.ReactNode; ancho?: string }) {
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

function BuscarProducto({ etiqueta, excluir, onElegir }: { etiqueta: string; excluir: number[]; onElegir: (p: Prod) => void }) {
  const [q, setQ] = useState('');
  const { data = [] } = useQuery({
    queryKey: ['tr-buscar', q],
    queryFn: () => productsApi.list({ search: q, limit: 8 }).then((r) => r.data?.data ?? []),
    enabled: q.trim().length >= 2,
  });
  return (
    <div className="relative">
      <input className="input-field" placeholder={etiqueta} aria-label={etiqueta} value={q} onChange={(e) => setQ(e.target.value)} />
      {q.trim().length >= 2 && data.length > 0 && (
        <div className="absolute z-10 mt-1 w-full bg-white dark:bg-gray-800 border rounded-lg shadow-lg max-h-56 overflow-auto">
          {data.filter((p: any) => !excluir.includes(p.id)).map((p: any) => (
            <button key={p.id} type="button" disabled={p.esCompuesto}
              className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-700 disabled:text-gray-400 flex justify-between"
              onClick={() => { onElegir({ ...p, unidad: p.unidadMedida?.abreviacion }); setQ(''); }}>
              <span>{p.descripcionCorta}</span>
              <span className="text-xs text-gray-400">{p.esCompuesto ? 'paquete' : p.codigoInterno}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function TransformacionesPage() {
  const qc = useQueryClient();
  const [desde, setDesde] = useState(inicioMes());
  const [hasta, setHasta] = useState(iso(new Date()));
  const [page, setPage] = useState(1);
  const [nueva, setNueva] = useState<null | { entradas: Linea[]; salidas: Linea[]; almacenId?: number }>(null);
  const [cancelando, setCancelando] = useState<any>(null);
  const [razon, setRazon] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['transformaciones', desde, hasta, page],
    queryFn: () => transformacionesApi.list({ desde, hasta, page }).then((r) => r.data),
  });
  const refrescar = () => { qc.invalidateQueries({ queryKey: ['transformaciones'] }); qc.invalidateQueries({ queryKey: ['inventory'] }); };

  const cancelar = useMutation({
    mutationFn: () => transformacionesApi.cancelar(cancelando.id, razon),
    onSuccess: () => { toast.success('Transformación cancelada: las entradas regresaron a sus lotes'); setCancelando(null); setRazon(''); refrescar(); },
    onError: (err) => toast.error(errorMsg(err, 'No se pudo cancelar')),
  });

  const repetir = (t: any) => setNueva({
    almacenId: t.almacenId,
    entradas: t.entradas.map((e: any) => ({ producto: { ...e.producto, unidad: e.producto.unidadMedida?.abreviacion, precioCompra: e.costoUnitario }, cantidad: String(e.cantidad) })),
    salidas: t.salidas.map((s: any) => ({ producto: { ...s.producto, unidad: s.producto.unidadMedida?.abreviacion }, cantidad: String(s.cantidad), participacion: '' })),
  });

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <div>
          <h1 className="page-title flex items-center gap-2"><Shuffle className="w-6 h-6" /> Transformaciones</h1>
          <p className="text-sm text-gray-500">Partir un bulto en kilos, reempacar o armar un producto con otros. El costo de lo que entra se reparte en lo que sale.</p>
        </div>
        <button onClick={() => setNueva({ entradas: [], salidas: [] })} className="btn-primary flex items-center gap-2"><Plus className="w-4 h-4" /> Nueva transformación</button>
      </div>

      <div className="flex flex-wrap gap-3 items-end">
        <div>
          <label htmlFor="t-desde" className="block text-sm font-medium mb-1">Desde</label>
          <input id="t-desde" type="date" className="input-field" value={desde} onChange={(e) => { setDesde(e.target.value); setPage(1); }} />
        </div>
        <div>
          <label htmlFor="t-hasta" className="block text-sm font-medium mb-1">Hasta</label>
          <input id="t-hasta" type="date" className="input-field" value={hasta} onChange={(e) => { setHasta(e.target.value); setPage(1); }} />
        </div>
      </div>

      <div className="card p-0">
        <table className="w-full">
          <thead className="border-b bg-gray-50 dark:bg-gray-700">
            <tr>
              {['Folio', 'Fecha', 'Entra', 'Sale', 'Costo', 'Merma', 'Estatus', ''].map((h) => (
                <th key={h} className="text-left px-4 py-3 text-sm font-medium text-gray-500">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading && <tr><td colSpan={8} className="text-center py-8 text-gray-400">Cargando…</td></tr>}
            {!isLoading && !data?.data?.length && <tr><td colSpan={8} className="text-center py-8 text-gray-400">No hay transformaciones en estas fechas</td></tr>}
            {data?.data?.map((t: any) => (
              <tr key={t.id} className={`align-top ${t.estatus === 'CANCELADA' ? 'text-gray-400' : ''}`}>
                <td className="px-4 py-3 text-sm font-mono">{t.folio}<span className="block text-xs font-sans text-gray-400">{t.almacen.nombre}</span></td>
                <td className="px-4 py-3 text-sm">{new Date(t.fecha).toLocaleDateString('es-MX')}</td>
                <td className="px-4 py-3 text-sm">
                  {t.entradas.map((e: any) => (
                    <div key={e.producto.id}>{num(e.cantidad)} {e.producto.unidadMedida?.abreviacion} {e.producto.descripcionCorta}
                      <span className="text-xs text-gray-400"> a {money(e.costoUnitario)}</span></div>
                  ))}
                </td>
                <td className="px-4 py-3 text-sm">
                  {t.salidas.map((s: any) => (
                    <div key={s.producto.id}>{num(s.cantidad)} {s.producto.unidadMedida?.abreviacion} {s.producto.descripcionCorta}
                      <span className="text-xs text-gray-400"> a {money(s.costoUnitario)}{s.lote ? ` · lote ${s.lote}` : ''}</span></div>
                  ))}
                </td>
                <td className="px-4 py-3 text-sm text-right">{money(t.costoEntrada)}</td>
                <td className="px-4 py-3 text-sm text-right">{t.merma != null ? num(t.merma) : '—'}</td>
                <td className="px-4 py-3">
                  <span className={t.estatus === 'CANCELADA' ? 'badge-danger' : 'badge-success'}>{t.estatus === 'CANCELADA' ? 'Cancelada' : 'Hecha'}</span>
                  {t.motivoCancelacion && <span className="block text-xs">{t.motivoCancelacion}</span>}
                  {t.notas && <span className="block text-xs text-gray-500">{t.notas}</span>}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <button className="text-primary-600 text-sm mr-3 inline-flex items-center gap-1" onClick={() => repetir(t)} title="Usar como plantilla"><Repeat2 className="w-4 h-4" /> Repetir</button>
                  {t.estatus === 'COMPLETADA' && <button className="text-red-600 text-sm" onClick={() => setCancelando(t)}>Cancelar</button>}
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

      {cancelando && (
        <Modal titulo={`Cancelar ${cancelando.folio}`} onClose={() => setCancelando(null)}>
          <p className="text-sm text-gray-600 dark:text-gray-300 mb-3">
            Lo producido sale de su lote y lo que entró regresa a los lotes de donde salió. Si ya se vendió o movió algo de lo producido, no se puede cancelar.
          </p>
          <label htmlFor="t-razon" className="block text-sm font-medium mb-1">Motivo</label>
          <input id="t-razon" className="input-field" value={razon} onChange={(e) => setRazon(e.target.value)} maxLength={500} />
          <div className="flex justify-end gap-2 mt-4">
            <button className="btn-secondary" onClick={() => setCancelando(null)}>Volver</button>
            <button className="btn-danger" disabled={!razon.trim() || cancelar.isPending} onClick={() => cancelar.mutate()}>Cancelar transformación</button>
          </div>
        </Modal>
      )}

      {nueva && <NuevaTransformacion inicial={nueva} onClose={() => setNueva(null)} onHecha={() => { setNueva(null); refrescar(); }} />}
    </div>
  );
}

function NuevaTransformacion({ inicial, onClose, onHecha }: { inicial: { entradas: Linea[]; salidas: Linea[]; almacenId?: number }; onClose: () => void; onHecha: () => void }) {
  const [almacenId, setAlmacenId] = useState<number | ''>(inicial.almacenId ?? '');
  const [entradas, setEntradas] = useState<Linea[]>(inicial.entradas);
  const [salidas, setSalidas] = useState<Linea[]>(inicial.salidas);
  const [notas, setNotas] = useState('');
  const { data: almacenes } = useQuery({ queryKey: ['warehouses'], queryFn: () => warehousesApi.list().then((r) => r.data) });

  const usados = [...entradas, ...salidas].map((l) => l.producto.id);
  const costoEstimado = entradas.reduce((s, e) => s + Number(e.cantidad || 0) * Number(e.producto.precioCompra || 0), 0);
  const explicitas = salidas.some((s) => Number(s.participacion || 0) > 0);
  const pesos = salidas.map((s) => (explicitas ? Number(s.participacion || 0) : Number(s.cantidad || 0)));
  const totalPesos = pesos.reduce((a, b) => a + b, 0);

  const crear = useMutation({
    mutationFn: () => transformacionesApi.create({
      almacenId: Number(almacenId),
      entradas: entradas.map((e) => ({ productoId: e.producto.id, cantidad: Number(e.cantidad) })),
      salidas: salidas.map((s) => ({
        productoId: s.producto.id, cantidad: Number(s.cantidad),
        ...(Number(s.participacion || 0) > 0 ? { participacion: Number(s.participacion) } : {}),
        ...(s.fechaCaducidad ? { fechaCaducidad: s.fechaCaducidad } : {}),
      })),
      notas: notas.trim() || undefined,
    }),
    onSuccess: (r: any) => { toast.success(`Transformación ${r.data.folio} registrada`); onHecha(); },
    onError: (err) => toast.error(errorMsg(err, 'No se pudo registrar')),
  });

  const valido = !!almacenId && entradas.length > 0 && salidas.length > 0
    && [...entradas, ...salidas].every((l) => Number(l.cantidad) > 0);

  const fila = (lista: Linea[], set: (l: Linea[]) => void, i: number, campo: keyof Linea, valor: string) =>
    set(lista.map((x, j) => (j === i ? { ...x, [campo]: valor } : x)));

  return (
    <Modal titulo="Nueva transformación" onClose={onClose} ancho="max-w-3xl">
      <div className="space-y-5">
        <div>
          <label htmlFor="nt-alm" className="block text-sm font-medium mb-1">Almacén</label>
          <select id="nt-alm" className="input-field" value={almacenId} onChange={(e) => setAlmacenId(Number(e.target.value) || '')}>
            <option value="">Selecciona…</option>
            {(almacenes || []).filter((a: any) => a.activo !== false).map((a: any) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
          </select>
        </div>

        <section>
          <h4 className="font-medium mb-2">Entra (se consume)</h4>
          {entradas.map((e, i) => (
            <div key={e.producto.id} className="flex items-center gap-2 mb-2">
              <span className="flex-1 text-sm">{e.producto.descripcionCorta} <span className="text-xs text-gray-400">{e.producto.codigoInterno}</span></span>
              <input type="number" min={0.0001} step="any" className="input-field w-28" aria-label={`Cantidad que entra de ${e.producto.descripcionCorta}`}
                value={e.cantidad} onChange={(ev) => fila(entradas, setEntradas, i, 'cantidad', ev.target.value)} />
              <span className="text-xs text-gray-500 w-10">{e.producto.unidad}</span>
              <button type="button" aria-label={`Quitar ${e.producto.descripcionCorta}`} className="text-red-500" onClick={() => setEntradas(entradas.filter((_, j) => j !== i))}><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
          <BuscarProducto etiqueta="Agregar lo que entra" excluir={usados} onElegir={(p) => setEntradas([...entradas, { producto: p, cantidad: '1' }])} />
        </section>

        <section>
          <h4 className="font-medium mb-1">Sale (se produce)</h4>
          <p className="text-xs text-gray-500 mb-2">El costo se reparte por cantidad. Si una salida vale más (primera contra segunda), pon su participación.</p>
          {salidas.map((s, i) => {
            const parte = totalPesos > 0 ? (costoEstimado * pesos[i]) / totalPesos : 0;
            return (
              <div key={s.producto.id} className="flex flex-wrap items-center gap-2 mb-2">
                <span className="flex-1 min-w-[10rem] text-sm">{s.producto.descripcionCorta}</span>
                <input type="number" min={0.0001} step="any" className="input-field w-24" aria-label={`Cantidad que sale de ${s.producto.descripcionCorta}`}
                  value={s.cantidad} onChange={(ev) => fila(salidas, setSalidas, i, 'cantidad', ev.target.value)} />
                <span className="text-xs text-gray-500 w-8">{s.producto.unidad}</span>
                <input type="number" min={0} step="any" className="input-field w-24" placeholder="Particip." aria-label={`Participación de ${s.producto.descripcionCorta}`}
                  value={s.participacion ?? ''} onChange={(ev) => fila(salidas, setSalidas, i, 'participacion', ev.target.value)} />
                <input type="date" className="input-field w-40" aria-label={`Caducidad de ${s.producto.descripcionCorta}`} title="Caducidad (opcional)"
                  value={s.fechaCaducidad ?? ''} onChange={(ev) => fila(salidas, setSalidas, i, 'fechaCaducidad', ev.target.value)} />
                <span className="text-xs text-gray-500 w-28 text-right">
                  ≈ {money(Number(s.cantidad) > 0 ? parte / Number(s.cantidad) : 0)} c/u
                </span>
                <button type="button" aria-label={`Quitar ${s.producto.descripcionCorta}`} className="text-red-500" onClick={() => setSalidas(salidas.filter((_, j) => j !== i))}><Trash2 className="w-4 h-4" /></button>
              </div>
            );
          })}
          <BuscarProducto etiqueta="Agregar lo que sale" excluir={usados} onElegir={(p) => setSalidas([...salidas, { producto: p, cantidad: '1' }])} />
        </section>

        <div>
          <label htmlFor="nt-notas" className="block text-sm font-medium mb-1">Notas</label>
          <input id="nt-notas" className="input-field" maxLength={500} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej. bulto con humedad, se seleccionó" />
        </div>

        <div className="flex justify-between items-center">
          <p className="text-sm text-gray-500">Costo estimado de lo que entra: <strong>{money(costoEstimado)}</strong> <span className="text-xs">(el real sale de los lotes)</span></p>
          <div className="flex gap-2">
            <button className="btn-secondary" onClick={onClose}>Cerrar</button>
            <button className="btn-primary" disabled={!valido || crear.isPending} onClick={() => crear.mutate()}>Registrar</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
