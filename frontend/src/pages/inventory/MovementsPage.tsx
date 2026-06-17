import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { inventoryApi } from '@/services/api';
import { Search } from 'lucide-react';

const tipoLabels: Record<string, string> = {
  ENTRADA_COMPRA: 'Compra', SALIDA_VENTA: 'Venta', AJUSTE_POSITIVO: 'Ajuste +', AJUSTE_NEGATIVO: 'Ajuste -',
  DEVOLUCION_COMPRA: 'Dev. Compra', DEVOLUCION_VENTA: 'Dev. Venta', MERMA: 'Merma',
  TRASPASO_ENTRADA: 'Traspaso Entrada', TRASPASO_SALIDA: 'Traspaso Salida', CADUCADO: 'Caducado',
};

const tipoColors: Record<string, string> = {
  ENTRADA_COMPRA: 'badge-success', SALIDA_VENTA: 'badge-danger', AJUSTE_POSITIVO: 'badge-info',
  AJUSTE_NEGATIVO: 'badge-warning', MERMA: 'badge-danger', TRASPASO_ENTRADA: 'badge-info',
  TRASPASO_SALIDA: 'badge-warning',
};

export default function MovementsPage() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ['movements', page],
    queryFn: () => inventoryApi.movements({ page, limit: 30 }).then((r) => r.data),
  });

  return (
    <div className="space-y-6">
      <h1 className="page-title">Historial de Movimientos</h1>
      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Tipo</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Producto</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Almacén</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Cantidad</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Costo</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Usuario</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={7} className="text-center py-8 text-gray-400">Cargando...</td></tr> :
             data?.data?.map((m: any) => (
              <tr key={m.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm text-gray-500">{new Date(m.fechaMovimiento).toLocaleString()}</td>
                <td className="px-4 py-3"><span className={tipoColors[m.tipoMovimiento] || 'badge-gray'}>{tipoLabels[m.tipoMovimiento] || m.tipoMovimiento}</span></td>
                <td className="px-4 py-3 text-sm">{m.producto?.descripcionCorta}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{m.almacen?.nombre}</td>
                <td className={`px-4 py-3 text-sm text-right font-medium ${['SALIDA_VENTA','AJUSTE_NEGATIVO','MERMA','TRASPASO_SALIDA'].includes(m.tipoMovimiento) ? 'text-red-600' : 'text-green-600'}`}>
                  {Number(m.cantidad).toFixed(2)}
                </td>
                <td className="px-4 py-3 text-sm text-right">${Number(m.costoTotal || 0).toFixed(2)}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{m.usuario?.nombre} {m.usuario?.apellidos}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && (
        <div className="flex justify-between text-sm text-gray-500">
          <span>Pág {data.page} de {data.totalPages} ({data.total} registros)</span>
          <div className="flex gap-2">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary text-sm">Anterior</button>
            <button onClick={() => setPage((p) => p + 1)} disabled={page >= data.totalPages} className="btn-secondary text-sm">Siguiente</button>
          </div>
        </div>
      )}
    </div>
  );
}
