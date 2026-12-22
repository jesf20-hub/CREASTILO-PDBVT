import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { devolucionesApi, motivosApi, salesApi } from '@/services/api';
import { Plus, Undo2 } from 'lucide-react';
import toast from 'react-hot-toast';

export default function DevolucionesPage() {
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [showDetail, setShowDetail] = useState<any>(null);
  const [ventaId, setVentaId] = useState<number | ''>('');
  const [motivo, setMotivo] = useState('');
  const [devItems, setDevItems] = useState<any[]>([]);
  const [ventaData, setVentaData] = useState<any>(null);
  const [loadingVenta, setLoadingVenta] = useState(false);
  const queryClient = useQueryClient();

  const { data } = useQuery({ queryKey: ['devoluciones', page], queryFn: () => devolucionesApi.list({ page, limit: 20 }).then((r) => r.data) });
  const { data: motivosMerma } = useQuery({ queryKey: ['motivos', 'MERMA'], queryFn: () => motivosApi.list('MERMA').then((r) => r.data) });
  const cambiar = (id: number, campos: any) => setDevItems(devItems.map((i) => (i.ventaDetalleId === id ? { ...i, ...campos } : i)));

  const createMutation = useMutation({
    mutationFn: (d: any) => devolucionesApi.create(d),
    onSuccess: () => { toast.success('Devolución registrada'); setShowForm(false); setDevItems([]); setVentaId(''); setMotivo(''); setVentaData(null); queryClient.invalidateQueries({ queryKey: ['devoluciones'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const loadVenta = async (id: number) => {
    setLoadingVenta(true);
    try {
      const { data: v } = await salesApi.get(id);
      if (v.estatus === 'CANCELADA') { toast.error('Venta cancelada'); return; }
      setVentaData(v);
      setDevItems(v.detalles?.map((d: any) => ({ ventaDetalleId: d.id, productoId: d.productoId, descripcion: d.producto?.descripcionCorta || d.productoId, cantidad: 0, precioUnitario: Number(d.precioUnitario), condicion: 'REVENDIBLE', motivoMermaId: '' })) || []);
    } catch { toast.error('Error al cargar venta'); } finally { setLoadingVenta(false); }
  };

  const handleCreate = () => {
    if (!ventaId || !motivo || devItems.every((i) => i.cantidad <= 0)) return toast.error('Complete todos los datos');
    const items = devItems.filter((i) => i.cantidad > 0);
    if (items.some((i) => i.condicion === 'MERMA' && !i.motivoMermaId)) return toast.error('Indica el motivo de merma de lo que no se puede revender');
    createMutation.mutate({
      ventaId: Number(ventaId), motivo,
      items: items.map((i) => ({
        ventaDetalleId: i.ventaDetalleId, cantidad: i.cantidad, condicion: i.condicion,
        ...(i.condicion === 'MERMA' ? { motivoMermaId: Number(i.motivoMermaId) } : {}),
      })),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Devoluciones / Notas de Crédito</h1>
        <button onClick={() => setShowForm(!showForm)} className="btn-primary flex items-center gap-2"><Plus className="w-4 h-4" /> Nueva Devolución</button>
      </div>

      {showForm && (
        <div className="card space-y-4">
          <h3 className="font-semibold">Registrar Devolución</h3>
          <div className="flex gap-3 items-end">
            <div className="flex-1">
              <label className="block text-sm font-medium text-gray-700 mb-1">Venta (ID o Folio)</label>
              <input type="number" placeholder="ID de venta" value={ventaId} onChange={(e) => { setVentaId(e.target.value ? Number(e.target.value) : ''); setVentaData(null); setDevItems([]); }} className="input-field" />
            </div>
            <button onClick={() => ventaId && loadVenta(Number(ventaId))} className="btn-secondary" disabled={!ventaId || loadingVenta}>{loadingVenta ? 'Cargando...' : 'Cargar Venta'}</button>
          </div>

          {ventaData && (
            <div>
              <p className="text-sm text-gray-600 mb-2">Venta #{ventaData.folio} - Total: ${Number(ventaData.total).toFixed(2)} - Fecha: {new Date(ventaData.createdAt).toLocaleDateString()}</p>
              <table className="w-full text-sm"><thead><tr className="border-b"><th className="text-left py-2">Producto</th><th className="text-right py-2">Vendido</th><th className="text-right py-2">Precio</th><th className="w-24 text-center py-2">Devolver</th><th className="text-left py-2 pl-3">Condición</th></tr></thead>
                <tbody>{devItems.map((item) => (
                  <tr key={item.ventaDetalleId} className="border-b">
                    <td className="py-2">{item.descripcion}</td>
                    <td className="py-2 text-right">{Number(ventaData.detalles?.find((d: any) => d.id === item.ventaDetalleId)?.cantidad || 0)}</td>
                    <td className="py-2 text-right">${item.precioUnitario.toFixed(2)}</td>
                    <td className="py-2 text-center"><input type="number" min={0} max={Number(ventaData.detalles?.find((d: any) => d.id === item.ventaDetalleId)?.cantidad || 0)} value={item.cantidad} onChange={(e) => cambiar(item.ventaDetalleId, { cantidad: parseFloat(e.target.value) || 0 })} className="input-field w-20 text-sm text-center" /></td>
                    <td className="py-2 pl-3">
                      <div className="flex gap-2">
                        <select aria-label={`Condición de ${item.descripcion}`} value={item.condicion} onChange={(e) => cambiar(item.ventaDetalleId, { condicion: e.target.value })} className="input-field text-sm w-36">
                          <option value="REVENDIBLE">Revendible</option>
                          <option value="MERMA">Merma (no se revende)</option>
                        </select>
                        {item.condicion === 'MERMA' && (
                          <select aria-label={`Motivo de merma de ${item.descripcion}`} value={item.motivoMermaId} onChange={(e) => cambiar(item.ventaDetalleId, { motivoMermaId: e.target.value })} className="input-field text-sm w-48">
                            <option value="">Motivo de merma…</option>
                            {motivosMerma?.map((m: any) => <option key={m.id} value={m.id}>{m.descripcion}</option>)}
                          </select>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
              <textarea placeholder="Motivo de la devolución (obligatorio)" value={motivo} onChange={(e) => setMotivo(e.target.value)} className="input-field mt-3" rows={2} />
              <button onClick={handleCreate} className="btn-primary mt-3" disabled={createMutation.isPending}>{createMutation.isPending ? 'Registrando...' : 'Registrar Devolución'}</button>
            </div>
          )}
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Folio</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Venta</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Tipo</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Motivo</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Total</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Fecha</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th></tr>
          </thead>
          <tbody className="divide-y">
            {data?.data?.map((d: any) => (
              <tr key={d.id} className="hover:bg-gray-50 text-sm">
                <td className="px-4 py-3 font-mono">{d.folio}</td>
                <td className="px-4 py-3">{d.venta?.folio}</td>
                <td className="px-4 py-3 text-center">{d.tipoDevolucion}</td>
                <td className="px-4 py-3 text-gray-500 max-w-[200px] truncate">{d.motivo}</td>
                <td className="px-4 py-3 text-center"><span className={d.estatus === 'COMPLETADA' ? 'badge-success' : 'badge-warning'}>{d.estatus}</span></td>
                <td className="px-4 py-3 text-right font-medium">${Number(d.total).toFixed(2)}</td>
                <td className="px-4 py-3 text-right text-gray-500">{new Date(d.createdAt).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-center">
                  <button onClick={async () => { try { const r = await devolucionesApi.get(d.id); setShowDetail(r.data); } catch { toast.error('Error'); } }} className="text-xs btn-secondary py-1">Ver</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showDetail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowDetail(null)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-4">Devolución {showDetail.folio}</h3>
            <div className="space-y-2 text-sm mb-4">
              <p><span className="text-gray-500">Venta:</span> #{showDetail.venta?.folio}</p>
              <p><span className="text-gray-500">Cliente:</span> {showDetail.venta?.cliente?.razonSocial || '-'}</p>
              <p><span className="text-gray-500">Motivo:</span> {showDetail.motivo}</p>
              <p><span className="text-gray-500">Registró:</span> {showDetail.usuario?.nombre} {showDetail.usuario?.apellidos}</p>
            </div>
            <table className="w-full text-sm mb-4"><thead><tr className="border-b"><th className="text-left py-2">Producto</th><th className="text-right py-2">Cant</th><th className="text-right py-2">Precio</th><th className="text-right py-2">Total</th></tr></thead>
              <tbody>{showDetail.detalles?.map((det: any) => (
                <tr key={det.id} className="border-b"><td className="py-2">{det.producto?.descripcionCorta}{det.condicion === 'MERMA' && <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-red-100 text-red-700">Merma</span>}</td><td className="py-2 text-right">{Number(det.cantidad)}</td><td className="py-2 text-right">${Number(det.precioUnitario).toFixed(2)}</td><td className="py-2 text-right font-medium">${Number(det.total).toFixed(2)}</td></tr>
              ))}</tbody>
            </table>
            <div className="text-right font-bold">Total: ${Number(showDetail.total).toFixed(2)}</div>
            <button onClick={() => setShowDetail(null)} className="btn-secondary mt-2">Cerrar</button>
          </div>
        </div>
      )}
    </div>
  );
}
