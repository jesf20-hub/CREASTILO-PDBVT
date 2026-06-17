import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { productsApi, inventoryApi, warehousesApi } from '@/services/api';
import { Search } from 'lucide-react';

export default function LotesPage() {
  const [page, setPage] = useState(1);
  const [filtroProducto, setFiltroProducto] = useState('');
  const [filtroAlmacen, setFiltroAlmacen] = useState<number | ''>('');
  const [filtroEstatus, setFiltroEstatus] = useState('');
  const [productSearch, setProductSearch] = useState('');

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
              </tr>
            ))}
          </tbody>
        </table>
      </div>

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
