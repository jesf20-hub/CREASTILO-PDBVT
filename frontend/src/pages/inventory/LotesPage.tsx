import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { productsApi, inventoryApi, mermasApi, motivosApi, warehousesApi } from '@/services/api';

const money = (n: number) => '$' + n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function LotesPage() {
  const [page, setPage] = useState(1);
  const [filtroProducto, setFiltroProducto] = useState('');
  const [filtroAlmacen, setFiltroAlmacen] = useState<number | ''>('');
  const [filtroEstatus, setFiltroEstatus] = useState('');
  const [productSearch, setProductSearch] = useState('');
  // Baja del lote a merma (Fase 5, ADR-015).
  const [baja, setBaja] = useState<any>(null);
  const [motivoBaja, setMotivoBaja] = useState<number | ''>('');
  const [notasBaja, setNotasBaja] = useState('');
  const queryClient = useQueryClient();
  const { data: motivosMerma } = useQuery({ queryKey: ['motivos', 'MERMA'], queryFn: () => motivosApi.list('MERMA').then((r) => r.data), enabled: !!baja });
  const darDeBaja = useMutation({
    mutationFn: () => mermasApi.bajaLote(baja.id, { ...(motivoBaja ? { motivoId: Number(motivoBaja) } : {}), ...(notasBaja.trim() ? { notas: notasBaja.trim() } : {}) }),
    onSuccess: (r: any) => {
      toast.success(`Lote dado de baja: merma ${r.data?.folio ?? ''}`);
      setBaja(null);
      queryClient.invalidateQueries({ queryKey: ['lotes'] });
      queryClient.invalidateQueries({ queryKey: ['mermas'] });
    },
    onError: (e: any) => toast.error(e.response?.data?.message || 'No se pudo dar de baja'),
  });
  const abrirBaja = (l: any) => { setBaja(l); setMotivoBaja(''); setNotasBaja(''); };

  const params: any = { page, limit: 30 };
  if (filtroAlmacen) params.almacenId = filtroAlmacen;
  if (filtroEstatus) params.estatus = filtroEstatus;
  if (filtroProducto) params.productoId = filtroProducto;

  const { data } = useQuery({
    queryKey: ['lotes', page, filtroAlmacen, filtroEstatus, filtroProducto],
    queryFn: () => inventoryApi.lotes(params).then((r) => r.data),
  });

  const { data: warehouses } = useQuery({ queryKey: ['warehouses'], queryFn: () => warehousesApi.list().then((r) => r.data) });

  const { data: products } = useQuery({
    queryKey: ['products-search-lote', productSearch],
    queryFn: () => productsApi.list({ search: productSearch, limit: 10 }).then((r) => r.data),
    enabled: productSearch.length > 1,
  });

  const isVencido = (fecha: string) => {
    if (!fecha) return false;
    return new Date(fecha) < new Date();
  };

  return (
    <div className="space-y-6">
      <h1 className="page-title">Lotes y Caducidades</h1>

      <div className="card">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="relative">
            <input type="text" placeholder="Buscar producto..." value={productSearch} onChange={(e) => setProductSearch(e.target.value)} className="input-field" />
            {productSearch && products?.data && (
              <div className="absolute z-10 bg-white border rounded-lg shadow-lg max-h-40 overflow-y-auto w-full">
                {products.data.map((p: any) => (
                  <button key={p.id} onClick={() => { setFiltroProducto(p.id); setProductSearch(p.descripcionCorta); }} className="w-full text-left px-4 py-2 hover:bg-gray-50 text-sm">{p.descripcionCorta}</button>
                ))}
              </div>
            )}
          </div>
          <select value={filtroAlmacen} onChange={(e) => setFiltroAlmacen(e.target.value ? Number(e.target.value) : '')} className="input-field">
            <option value="">Todos los almacenes</option>
            {warehouses?.map((w: any) => <option key={w.id} value={w.id}>{w.nombre}</option>)}
          </select>
          <select value={filtroEstatus} onChange={(e) => setFiltroEstatus(e.target.value)} className="input-field">
            <option value="">Todos los estatus</option>
            <option value="DISPONIBLE">Disponible</option>
            <option value="AGOTADO">Agotado</option>
            <option value="VENCIDO">Vencido</option>
          </select>
          <button onClick={() => { setFiltroProducto(''); setProductSearch(''); setFiltroAlmacen(''); setFiltroEstatus(''); }} className="btn-secondary">Limpiar</button>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Producto</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Almacén</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Lote</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Caducidad</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Disponible</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Costo</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th>
              <th className="px-4 py-3"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {data?.data?.map((l: any) => (
              <tr key={l.id} className={`hover:bg-gray-50 text-sm ${isVencido(l.fechaCaducidad) ? 'bg-red-50' : ''}`}>
                <td className="px-4 py-3">{l.producto?.descripcionCorta || '-'}</td>
                <td className="px-4 py-3 text-gray-500">{l.almacen?.nombre}</td>
                <td className="px-4 py-3 font-mono">{l.numeroLote}</td>
                <td className="px-4 py-3 text-center">
                  {l.fechaCaducidad ? (
                    <span className={isVencido(l.fechaCaducidad) ? 'text-red-600 font-medium' : ''}>
                      {new Date(l.fechaCaducidad).toLocaleDateString()}
                      {isVencido(l.fechaCaducidad) && ' VENCIDO'}
                    </span>
                  ) : '-'}
                </td>
                <td className="px-4 py-3 text-right font-medium">{Number(l.cantidadActual).toFixed(2)}</td>
                <td className="px-4 py-3 text-right">${Number(l.costoUnitario).toFixed(2)}</td>
                <td className="px-4 py-3 text-center">
                  <span className={l.estatus === 'DISPONIBLE' ? 'badge-success' : l.estatus === 'AGOTADO' ? 'badge-gray' : 'badge-danger'}>{l.estatus}</span>
                </td>
                <td className="px-4 py-3 text-right">
                  {Number(l.cantidadActual) > 0 && (
                    <button onClick={() => abrirBaja(l)} className={`text-sm hover:underline ${isVencido(l.fechaCaducidad) ? 'text-red-600 font-medium' : 'text-gray-600'}`}>
                      Dar de baja
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {baja && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-labelledby="baja-titulo">
          <div className="bg-white dark:bg-gray-800 rounded-xl p-6 w-full max-w-md space-y-4">
            <h3 id="baja-titulo" className="font-semibold text-lg">Dar de baja el lote {baja.numeroLote}</h3>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Sale todo lo que queda como merma: <b>{Number(baja.cantidadActual).toLocaleString('es-MX')}</b> de {baja.producto?.descripcionCorta} en {baja.almacen?.nombre},
              con costo aproximado de <b>{money(Number(baja.cantidadActual) * Number(baja.costoUnitario))}</b>. Se puede deshacer cancelando la merma.
            </p>
            <div>
              <label htmlFor="baja-motivo" className="block text-sm font-medium mb-1">Motivo</label>
              <select id="baja-motivo" value={motivoBaja} onChange={(e) => setMotivoBaja(e.target.value ? Number(e.target.value) : '')} className="input-field">
                <option value="">Automático: {isVencido(baja.fechaCaducidad) ? 'Caducado' : 'Podrido / descompuesto'}</option>
                {motivosMerma?.map((m: any) => <option key={m.id} value={m.id}>{m.descripcion}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="baja-notas" className="block text-sm font-medium mb-1">Notas (opcional)</label>
              <input id="baja-notas" value={notasBaja} onChange={(e) => setNotasBaja(e.target.value)} className="input-field" />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setBaja(null)} className="btn-secondary">Cancelar</button>
              <button onClick={() => darDeBaja.mutate()} disabled={darDeBaja.isPending} className="btn-danger">
                {darDeBaja.isPending ? 'Dando de baja…' : 'Dar de baja'}
              </button>
            </div>
          </div>
        </div>
      )}

      {data && <div className="flex justify-between text-sm text-gray-500">
        <span>Pág {data.page} de {data.totalPages} ({data.total} lotes)</span>
        <div className="flex gap-2">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary text-sm">Anterior</button>
          <button onClick={() => setPage((p) => p + 1)} disabled={page >= data.totalPages} className="btn-secondary text-sm">Siguiente</button>
        </div>
      </div>}
    </div>
  );
}
