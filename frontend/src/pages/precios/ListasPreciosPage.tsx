import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Tags, Plus, Pencil, Trash2, X, Save, History, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { clientsApi, preciosApi, productsApi } from '@/services/api';

/**
 * Listas de precios por cliente o grupo e historial de precios (ADR-014). El renglón que
 * aplica es el de mayor "desde" que alcance la cantidad; sin renglón, el precio base.
 */

const dinero = (n: any) => '$' + (Number(n) || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const error = (e: any, def: string) => {
  const m = e?.response?.data?.message;
  toast.error(Array.isArray(m) ? m.join(', ') : m || def);
};
const BASES: [string, string][] = [['MENUDEO', 'Menudeo'], ['MAYOREO', 'Mayoreo'], ['DISTRIBUIDOR', 'Distribuidor']];
const CAMPOS: Record<string, string> = { COMPRA: 'Costo de compra', MENUDEO: 'Menudeo', MAYOREO: 'Mayoreo', DISTRIBUIDOR: 'Distribuidor', LISTA: 'Lista' };

export default function ListasPreciosPage() {
  const [tab, setTab] = useState<'listas' | 'historial'>('listas');
  return (
    <div className="space-y-6">
      <h1 className="page-title flex items-center gap-2"><Tags className="w-6 h-6" /> Listas de precios</h1>
      <div className="flex gap-2 border-b">
        {([['listas', 'Listas'], ['historial', 'Historial de precios']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 text-sm -mb-px border-b-2 ${tab === k ? 'border-primary-600 text-primary-700 font-medium' : 'border-transparent text-gray-500'}`}>{l}</button>
        ))}
      </div>
      {tab === 'listas' ? <Listas /> : <Historial />}
    </div>
  );
}

// ───────────── listas ─────────────

function Listas() {
  const qc = useQueryClient();
  const [sel, setSel] = useState<number | null>(null);
  const [edit, setEdit] = useState<any | null>(null);
  const { data: listas = [], isLoading } = useQuery({ queryKey: ['listas-precios'], queryFn: () => preciosApi.listas().then((r) => r.data) });
  const activa = listas.find((l: any) => l.id === sel) ?? listas[0] ?? null;
  const borrar = useMutation({
    mutationFn: (id: number) => preciosApi.borrarLista(id),
    onSuccess: () => { toast.success('Lista borrada'); setSel(null); qc.invalidateQueries({ queryKey: ['listas-precios'] }); },
    onError: (e) => error(e, 'No se pudo borrar'),
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
      <div className="space-y-2">
        <button className="btn-primary w-full flex items-center justify-center gap-2" onClick={() => setEdit({})}><Plus className="w-4 h-4" /> Nueva lista</button>
        {isLoading ? <div className="text-gray-400 text-sm">Cargando...</div> : listas.length === 0 ? (
          <div className="card text-sm text-gray-500">Aún no hay listas. Crea una (por ejemplo "Tienditas" o "Restaurantes") y asígnale clientes.</div>
        ) : listas.map((l: any) => (
          <button key={l.id} onClick={() => setSel(l.id)} className={`card w-full text-left ${activa?.id === l.id ? 'ring-2 ring-primary-500' : ''} ${l.activa ? '' : 'opacity-60'}`}>
            <div className="font-medium">{l.nombre}{l.activa ? '' : ' · inactiva'}</div>
            <div className="text-xs text-gray-500">Base {l.base.toLowerCase()} · {l._count.items} precio(s) · {l._count.clientes} cliente(s)</div>
          </button>
        ))}
      </div>
      <div className="lg:col-span-3">
        {activa ? (
          <DetalleLista
            id={activa.id}
            onEditar={() => setEdit(activa)}
            onBorrar={() => { if (confirm(`¿Borrar la lista "${activa.nombre}"?`)) borrar.mutate(activa.id); }}
          />
        ) : <div className="card text-center text-gray-400 py-10">Elige o crea una lista</div>}
      </div>
      {edit && <ListaModal lista={edit} onClose={() => setEdit(null)} onSaved={(id) => { setEdit(null); setSel(id); qc.invalidateQueries({ queryKey: ['listas-precios'] }); qc.invalidateQueries({ queryKey: ['lista-precio'] }); }} />}
    </div>
  );
}

function ListaModal({ lista, onClose, onSaved }: { lista: any; onClose: () => void; onSaved: (id: number) => void }) {
  const nueva = !lista.id;
  const [f, setF] = useState({ nombre: lista.nombre ?? '', descripcion: lista.descripcion ?? '', base: lista.base ?? 'MENUDEO', activa: lista.activa ?? true });
  const m = useMutation({
    mutationFn: () => (nueva ? preciosApi.crearLista(f) : preciosApi.actualizarLista(lista.id, f)),
    onSuccess: (r) => { toast.success('Lista guardada'); onSaved(r.data.id); },
    onError: (e) => error(e, 'No se pudo guardar'),
  });
  return (
    <Modal titulo={nueva ? 'Nueva lista de precios' : `Editar ${lista.nombre}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
        <Campo label="Nombre *"><input className="input-field" required maxLength={80} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></Campo>
        <Campo label="Descripción"><input className="input-field" maxLength={255} value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} /></Campo>
        <Campo label="Precio para los productos que no están en la lista">
          <select className="input-field" value={f.base} onChange={(e) => setF({ ...f, base: e.target.value })}>
            {BASES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Campo>
        {!nueva && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.activa} onChange={(e) => setF({ ...f, activa: e.target.checked })} /> Activa (inactiva: sus clientes pagan menudeo)</label>}
        <Botones onClose={onClose} cargando={m.isPending} />
      </form>
    </Modal>
  );
}

interface Borrador { productoId: number; codigo: string; nombre: string; cantidadMinima: string; precio: string; costo: number }

function DetalleLista({ id, onEditar, onBorrar }: { id: number; onEditar: () => void; onBorrar: () => void }) {
  const qc = useQueryClient();
  const { data: lista, isLoading } = useQuery({ queryKey: ['lista-precio', id], queryFn: () => preciosApi.lista(id).then((r) => r.data) });
  const [cambios, setCambios] = useState<Record<number, string>>({});
  const [nuevos, setNuevos] = useState<Borrador[]>([]);
  const [buscar, setBuscar] = useState('');
  const [motivo, setMotivo] = useState('');
  const [verClientes, setVerClientes] = useState(false);
  useEffect(() => { setCambios({}); setNuevos([]); }, [id]);

  const { data: productos = [] } = useQuery({
    queryKey: ['buscar-productos', buscar],
    queryFn: () => productsApi.list({ search: buscar, limit: 8 }).then((r) => r.data?.data ?? []),
    enabled: buscar.trim().length >= 2,
  });

  const refrescar = () => { qc.invalidateQueries({ queryKey: ['lista-precio', id] }); qc.invalidateQueries({ queryKey: ['listas-precios'] }); qc.invalidateQueries({ queryKey: ['historial-precios'] }); };
  const guardar = useMutation({
    mutationFn: () => {
      const renglones = [
        ...Object.entries(cambios).map(([rid, precio]) => {
          const it = lista.items.find((x: any) => x.id === Number(rid));
          return { productoId: it.productoId, cantidadMinima: Number(it.cantidadMinima), precio: Number(precio) };
        }),
        ...nuevos.map((n) => ({ productoId: n.productoId, cantidadMinima: Number(n.cantidadMinima) || 1, precio: Number(n.precio) })),
      ];
      return preciosApi.guardarRenglones(id, renglones, motivo.trim() || undefined);
    },
    onSuccess: (r: any) => { toast.success(`${r.data.cambiados} precio(s) guardados`); setCambios({}); setNuevos([]); setMotivo(''); refrescar(); },
    onError: (e) => error(e, 'No se pudo guardar'),
  });
  const quitar = useMutation({
    mutationFn: (renglonId: number) => preciosApi.borrarRenglon(id, renglonId),
    onSuccess: () => { toast.success('Precio quitado de la lista'); refrescar(); },
    onError: (e) => error(e, 'No se pudo quitar'),
  });

  if (isLoading || !lista) return <div className="card text-center py-8 text-gray-400">Cargando...</div>;
  const pendientes = Object.keys(cambios).length + nuevos.length;
  const invalido = nuevos.some((n) => n.precio === '' || Number(n.precio) < 0 || !(Number(n.cantidadMinima) > 0))
    || Object.values(cambios).some((v) => v === '' || Number(v) < 0);
  const agregar = (p: any) => {
    setNuevos([...nuevos, { productoId: p.id, codigo: p.codigoInterno, nombre: p.descripcionCorta, cantidadMinima: '1', precio: String(Number(p.precioMayoreo) || Number(p.precioMenudeo) || ''), costo: Number(p.precioCompra) || 0 }]);
    setBuscar('');
  };

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <div className="text-lg font-semibold">{lista.nombre} {lista.activa ? '' : <span className="badge-gray">Inactiva</span>}</div>
          <div className="text-sm text-gray-500">{lista.descripcion || 'Sin descripción'} · lo que no está en la lista se cobra a precio {lista.base.toLowerCase()}</div>
        </div>
        <button className="btn-secondary flex items-center gap-2" onClick={() => setVerClientes(true)}><Users className="w-4 h-4" /> Clientes ({lista.clientes.length})</button>
        <button className="btn-secondary p-2" title="Editar" onClick={onEditar}><Pencil className="w-4 h-4" /></button>
        <button className="btn-secondary p-2 text-red-600" title="Borrar" onClick={onBorrar}><Trash2 className="w-4 h-4" /></button>
      </div>

      <div className="card space-y-2">
        <div className="relative">
          <input className="input-field" placeholder="Agregar producto: busca por nombre o código..." value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          {buscar.trim().length >= 2 && productos.length > 0 && (
            <div className="absolute z-10 mt-1 w-full bg-white dark:bg-gray-800 border rounded-lg shadow-lg max-h-64 overflow-y-auto">
              {productos.map((p: any) => (
                <button key={p.id} className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex justify-between" onClick={() => agregar(p)}>
                  <span><span className="font-mono text-gray-500">{p.codigoInterno}</span> {p.descripcionCorta}</span>
                  <span className="text-gray-500">men. {dinero(p.precioMenudeo)} · may. {dinero(p.precioMayoreo)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <p className="text-xs text-gray-500">Para precio por volumen agrega el mismo producto otra vez con otra cantidad "desde" (por ejemplo: desde 1 a $20, desde 12 a $18).</p>
      </div>

      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-3 py-2">Producto</th><th className="text-right px-3 py-2">Desde</th>
              <th className="text-right px-3 py-2">Costo</th><th className="text-right px-3 py-2">Menudeo</th>
              <th className="text-right px-3 py-2 w-40">Precio en lista</th><th />
            </tr>
          </thead>
          <tbody className="divide-y">
            {nuevos.map((n, i) => (
              <tr key={`n${i}`} className="bg-green-50">
                <td className="px-3 py-2"><span className="font-mono text-gray-500">{n.codigo}</span> {n.nombre} <span className="badge-success">nuevo</span></td>
                <td className="px-3 py-2"><input type="number" min="0.001" step="any" className="input-field w-24 text-right py-1" value={n.cantidadMinima} onChange={(e) => setNuevos(nuevos.map((x, j) => (j === i ? { ...x, cantidadMinima: e.target.value } : x)))} /></td>
                <td className="px-3 py-2 text-right font-mono text-gray-500">{dinero(n.costo)}</td>
                <td />
                <td className="px-3 py-2"><input type="number" min="0" step="0.01" className={`input-field text-right py-1 ${Number(n.precio) < n.costo ? 'border-red-400' : ''}`} value={n.precio} onChange={(e) => setNuevos(nuevos.map((x, j) => (j === i ? { ...x, precio: e.target.value } : x)))} /></td>
                <td className="px-2"><button className="text-gray-400 hover:text-red-600" onClick={() => setNuevos(nuevos.filter((_, j) => j !== i))}><X className="w-4 h-4" /></button></td>
              </tr>
            ))}
            {lista.items.length === 0 && nuevos.length === 0 ? (
              <tr><td colSpan={6} className="text-center py-6 text-gray-400">La lista no tiene precios propios: todos sus productos van a precio {lista.base.toLowerCase()}</td></tr>
            ) : lista.items.map((it: any) => {
              const valor = cambios[it.id] ?? String(Number(it.precio));
              const bajo = Number(valor) < Number(it.producto.precioCompra);
              return (
                <tr key={it.id} className={cambios[it.id] !== undefined ? 'bg-yellow-50' : ''}>
                  <td className="px-3 py-2"><span className="font-mono text-gray-500">{it.producto.codigoInterno}</span> {it.producto.descripcionCorta}</td>
                  <td className="px-3 py-2 text-right">{Number(it.cantidadMinima)}</td>
                  <td className="px-3 py-2 text-right font-mono text-gray-500">{dinero(it.producto.precioCompra)}</td>
                  <td className="px-3 py-2 text-right font-mono text-gray-500">{dinero(it.producto.precioMenudeo)}</td>
                  <td className="px-3 py-2">
                    <input type="number" min="0" step="0.01" className={`input-field text-right py-1 ${bajo ? 'border-red-400' : ''}`} value={valor}
                      onChange={(e) => {
                        const v = e.target.value;
                        const c = { ...cambios };
                        if (Number(v) === Number(it.precio) && v !== '') delete c[it.id]; else c[it.id] = v;
                        setCambios(c);
                      }} />
                    {bajo && <div className="text-[10px] text-red-600 text-right">abajo del costo</div>}
                  </td>
                  <td className="px-2"><button className="text-gray-400 hover:text-red-600" title="Quitar de la lista" onClick={() => { if (confirm(`¿Quitar ${it.producto.descripcionCorta} (desde ${Number(it.cantidadMinima)}) de la lista?`)) quitar.mutate(it.id); }}><Trash2 className="w-4 h-4" /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {pendientes > 0 && (
        <div className="card flex flex-wrap items-end gap-3">
          <div className="text-sm"><b>{pendientes}</b> precio(s) por guardar</div>
          <div className="flex-1 min-w-60"><Campo label="Motivo (queda en el historial)"><input className="input-field" maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Aumento del proveedor" /></Campo></div>
          <button className="btn-secondary" onClick={() => { setCambios({}); setNuevos([]); }}>Descartar</button>
          <button className="btn-primary flex items-center gap-2" disabled={guardar.isPending || invalido} onClick={() => guardar.mutate()}><Save className="w-4 h-4" /> Guardar precios</button>
        </div>
      )}

      {verClientes && <ClientesModal lista={lista} onClose={() => setVerClientes(false)} onSaved={() => { setVerClientes(false); refrescar(); }} />}
    </div>
  );
}

function ClientesModal({ lista, onClose, onSaved }: { lista: any; onClose: () => void; onSaved: () => void }) {
  const [elegidos, setElegidos] = useState<Map<number, string>>(new Map(lista.clientes.map((c: any) => [c.id, c.nombreComercial || c.razonSocial || c.codigo])));
  const [buscar, setBuscar] = useState('');
  const { data: clientes = [] } = useQuery({
    queryKey: ['buscar-clientes', buscar],
    queryFn: () => clientsApi.list({ search: buscar, limit: 10 }).then((r) => r.data?.data ?? []),
    enabled: buscar.trim().length >= 2,
  });
  const m = useMutation({
    mutationFn: () => preciosApi.asignarClientes(lista.id, [...elegidos.keys()]),
    onSuccess: () => { toast.success('Clientes actualizados'); onSaved(); },
    onError: (e) => error(e, 'No se pudo guardar'),
  });
  return (
    <Modal titulo={`Clientes de ${lista.nombre}`} onClose={onClose}>
      <div className="space-y-3">
        <input className="input-field" placeholder="Buscar cliente para agregar..." value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        {buscar.trim().length >= 2 && (
          <div className="border rounded-lg max-h-48 overflow-y-auto divide-y">
            {clientes.map((c: any) => (
              <button key={c.id} disabled={elegidos.has(c.id)} className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-40"
                onClick={() => { const m2 = new Map(elegidos); m2.set(c.id, c.nombreComercial || c.razonSocial || c.codigo); setElegidos(m2); }}>
                {c.codigo} · {c.nombreComercial || c.razonSocial}{c.listaPrecioId && c.listaPrecioId !== lista.id ? <span className="text-xs text-amber-600"> (tiene otra lista: se cambia)</span> : ''}
              </button>
            ))}
            {clientes.length === 0 && <div className="px-3 py-2 text-sm text-gray-400">Sin resultados</div>}
          </div>
        )}
        <div className="text-sm font-medium">{elegidos.size} cliente(s) en la lista</div>
        <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto">
          {[...elegidos.entries()].map(([cid, nombre]) => (
            <span key={cid} className="badge-gray flex items-center gap-1">{nombre}
              <button onClick={() => { const m2 = new Map(elegidos); m2.delete(cid); setElegidos(m2); }}><X className="w-3 h-3" /></button>
            </span>
          ))}
        </div>
        <p className="text-xs text-gray-500">Un cliente sólo tiene una lista. Los que quites pagan el precio base.</p>
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={m.isPending} onClick={() => m.mutate()}>Guardar</button>
        </div>
      </div>
    </Modal>
  );
}

// ───────────── historial ─────────────

function Historial() {
  const [f, setF] = useState({ productoId: '', listaId: '', campo: '', desde: '', hasta: '' });
  const [page, setPage] = useState(1);
  const [buscar, setBuscar] = useState('');
  const [producto, setProducto] = useState<any | null>(null);
  const { data: listas = [] } = useQuery({ queryKey: ['listas-precios'], queryFn: () => preciosApi.listas().then((r) => r.data) });
  const { data: productos = [] } = useQuery({
    queryKey: ['buscar-productos', buscar],
    queryFn: () => productsApi.list({ search: buscar, limit: 8 }).then((r) => r.data?.data ?? []),
    enabled: buscar.trim().length >= 2 && !producto,
  });
  const params = Object.fromEntries(Object.entries({ ...f, page, limit: 50 }).filter(([, v]) => v !== ''));
  const { data, isLoading } = useQuery({ queryKey: ['historial-precios', params], queryFn: () => preciosApi.historial(params).then((r) => r.data) });
  const set = (k: keyof typeof f, v: string) => { setF({ ...f, [k]: v }); setPage(1); };

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap gap-3 items-end">
        <div className="relative w-72">
          <Campo label="Producto">
            {producto ? (
              <div className="input-field flex justify-between items-center"><span className="truncate">{producto.descripcionCorta}</span><button onClick={() => { setProducto(null); set('productoId', ''); }}><X className="w-4 h-4" /></button></div>
            ) : <input className="input-field" placeholder="Todos" value={buscar} onChange={(e) => setBuscar(e.target.value)} />}
          </Campo>
          {!producto && buscar.trim().length >= 2 && productos.length > 0 && (
            <div className="absolute z-10 mt-1 w-full bg-white dark:bg-gray-800 border rounded-lg shadow-lg max-h-56 overflow-y-auto">
              {productos.map((p: any) => (
                <button key={p.id} className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50" onClick={() => { setProducto(p); setBuscar(''); set('productoId', String(p.id)); }}>{p.codigoInterno} · {p.descripcionCorta}</button>
              ))}
            </div>
          )}
        </div>
        <Campo label="Precio">
          <select className="input-field" value={f.campo} onChange={(e) => set('campo', e.target.value)}>
            <option value="">Todos</option>
            {Object.entries(CAMPOS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Campo>
        <Campo label="Lista">
          <select className="input-field" value={f.listaId} onChange={(e) => set('listaId', e.target.value)}>
            <option value="">Todas</option>
            {listas.map((l: any) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
          </select>
        </Campo>
        <Campo label="Desde"><input type="date" className="input-field" value={f.desde} onChange={(e) => set('desde', e.target.value)} /></Campo>
        <Campo label="Hasta"><input type="date" className="input-field" value={f.hasta} onChange={(e) => set('hasta', e.target.value)} /></Campo>
      </div>
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-3 py-2">Fecha</th><th className="text-left px-3 py-2">Producto</th><th className="text-left px-3 py-2">Precio</th>
              <th className="text-right px-3 py-2">Antes</th><th className="text-right px-3 py-2">Ahora</th><th className="text-right px-3 py-2">Cambio</th>
              <th className="text-left px-3 py-2">Quién · motivo</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={7} className="text-center py-6 text-gray-400">Cargando...</td></tr>
              : !data?.data?.length ? <tr><td colSpan={7} className="text-center py-6 text-gray-400"><History className="w-8 h-8 mx-auto mb-1 opacity-30" />Sin cambios registrados</td></tr>
              : data.data.map((c: any) => (
                <tr key={c.id}>
                  <td className="px-3 py-2 whitespace-nowrap">{new Date(c.createdAt).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</td>
                  <td className="px-3 py-2"><span className="font-mono text-gray-500">{c.producto?.codigoInterno}</span> {c.producto?.descripcionCorta}</td>
                  <td className="px-3 py-2">{c.campo === 'LISTA' ? `Lista ${c.lista?.nombre ?? '(borrada)'}${Number(c.cantidadMinima) > 1 ? ` desde ${Number(c.cantidadMinima)}` : ''}` : CAMPOS[c.campo] ?? c.campo}</td>
                  <td className="px-3 py-2 text-right font-mono">{c.precioAnterior != null ? dinero(c.precioAnterior) : <span className="text-gray-400">alta</span>}</td>
                  <td className="px-3 py-2 text-right font-mono">{c.precioNuevo != null ? dinero(c.precioNuevo) : <span className="text-gray-400">quitado</span>}</td>
                  <td className={`px-3 py-2 text-right font-mono ${c.diferencia > 0 ? 'text-red-600' : c.diferencia < 0 ? 'text-green-700' : ''}`}>
                    {c.diferencia != null ? `${c.diferencia > 0 ? '+' : ''}${c.diferencia.toFixed(2)}${c.porcentaje != null ? ` (${c.porcentaje > 0 ? '+' : ''}${c.porcentaje}%)` : ''}` : ''}
                  </td>
                  <td className="px-3 py-2 text-gray-600">{c.usuario ? `${c.usuario.nombre} ${c.usuario.apellidos ?? ''}`.trim() : 'Sistema'}{c.motivo ? ` · ${c.motivo}` : ''}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {data && data.totalPages > 1 && (
        <div className="flex justify-between items-center text-sm text-gray-500">
          <span>Página {data.page} de {data.totalPages} ({data.total} cambios)</span>
          <div className="flex gap-2">
            <button className="btn-secondary text-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
            <button className="btn-secondary text-sm" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>Siguiente</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ───────────── comunes ─────────────

function Modal({ titulo, onClose, children }: { titulo: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 overflow-y-auto py-10">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl w-full max-w-lg p-6 mx-4">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-semibold">{titulo}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{label}</span>
      {children}
    </label>
  );
}

function Botones({ onClose, cargando }: { onClose: () => void; cargando: boolean }) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button>
      <button type="submit" className="btn-primary" disabled={cargando}>{cargando ? 'Guardando...' : 'Guardar'}</button>
    </div>
  );
}
