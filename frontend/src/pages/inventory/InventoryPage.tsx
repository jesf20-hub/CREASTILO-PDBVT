import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { inventoryApi, warehousesApi } from '@/services/api';
import { Search, AlertTriangle, Package, Filter } from 'lucide-react';
import ExportButton from '@/components/ui/ExportButton';
import toast from 'react-hot-toast';

export default function InventoryPage() {
  const [search, setSearch] = useState('');
  const [filtro, setFiltro] = useState('');
  const [almacenId, setAlmacenId] = useState<number | ''>('');
  const [showAdjust, setShowAdjust] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [adjProductoId, setAdjProductoId] = useState<number | null>(null);
  // Almacén de la tarjeta elegida: antes, sin filtro, todo iba al almacén 1 (ADR-016).
  const [almacenSel, setAlmacenSel] = useState<number | null>(null);
  const [adjAplicaLote, setAdjAplicaLote] = useState(false);
  const [adjLoteId, setAdjLoteId] = useState<number | ''>('');
  const [adjCantidad, setAdjCantidad] = useState('');
  const [adjTipo, setAdjTipo] = useState('AJUSTE_POSITIVO');
  const [adjObs, setAdjObs] = useState('');
  const [transProductoId, setTransProductoId] = useState<number | null>(null);
  const [transDestino, setTransDestino] = useState<number | ''>('');
  const [transCantidad, setTransCantidad] = useState('');
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['inventory', search, filtro, almacenId],
    queryFn: () => inventoryApi.list({ search, filtro, almacenId: almacenId || undefined, page: 1, limit: 50 }).then((r) => r.data),
  });

  const { data: warehouses } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => warehousesApi.list().then((r) => r.data),
  });

  const { data: lotesAjuste } = useQuery({
    queryKey: ['lotes', 'ajuste', adjProductoId, almacenSel, adjTipo],
    queryFn: async () => {
      const pedir = (extra: any) => inventoryApi.lotes({ productoId: adjProductoId, almacenId: almacenSel, ...extra }).then((r) => r.data?.data ?? []);
      const disponibles = await pedir({ estatus: 'DISPONIBLE', limit: 100 });
      // Un sobrante puede ser de un lote que ya se dio por agotado (ADR-016).
      return adjTipo === 'AJUSTE_POSITIVO' ? [...disponibles, ...(await pedir({ estatus: 'AGOTADO', orden: 'recientes', limit: 20 }))] : disponibles;
    },
    enabled: showAdjust && adjAplicaLote && !!adjProductoId && !!almacenSel,
  });

  const adjustMutation = useMutation({
    mutationFn: (d: any) => inventoryApi.adjust(d),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['inventory'] }); queryClient.invalidateQueries({ queryKey: ['lotes'] }); toast.success('Ajuste registrado'); setShowAdjust(false); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const transferMutation = useMutation({
    mutationFn: (d: any) => inventoryApi.transfer(d),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['inventory'] }); toast.success('Traspaso exitoso'); setShowTransfer(false); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const handleAdjust = () => {
    if (!adjProductoId || !almacenSel || !adjCantidad) return toast.error('Complete los datos');
    adjustMutation.mutate({
      productoId: adjProductoId, almacenId: almacenSel, cantidad: parseFloat(adjCantidad), tipoMovimiento: adjTipo, observaciones: adjObs,
      ...(adjLoteId ? { loteId: adjLoteId } : {}),
    });
  };

  const handleTransfer = () => {
    if (!transProductoId || !almacenSel || !transDestino || !transCantidad) return toast.error('Complete los datos');
    transferMutation.mutate({ productoId: transProductoId, almacenOrigenId: almacenSel, almacenDestinoId: transDestino, cantidad: parseFloat(transCantidad) });
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Inventario</h1>
        <ExportButton endpoint="inventory" filename="inventario" />
      </div>

      <div className="flex gap-4 flex-wrap">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input type="text" placeholder="Buscar producto..." value={search} onChange={(e) => setSearch(e.target.value)} className="input-field pl-10" />
        </div>
        <select value={almacenId} onChange={(e) => setAlmacenId(e.target.value ? Number(e.target.value) : '')} className="input-field w-48">
          <option value="">Todos los almacenes</option>
          {warehouses?.map((w: any) => <option key={w.id} value={w.id}>{w.nombre}</option>)}
        </select>
        <select value={filtro} onChange={(e) => setFiltro(e.target.value)} className="input-field w-44">
          <option value="">Todos</option>
          <option value="agotados">Agotados</option>
          <option value="bajo_stock">Bajo stock</option>
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {isLoading ? <div className="col-span-full text-center py-8 text-gray-400">Cargando...</div> :
         data?.data?.length === 0 ? <div className="col-span-full text-center py-8 text-gray-400"><Package className="w-12 h-12 mx-auto mb-2 opacity-30" />Sin registros</div> :
         data?.data?.map((item: any) => (
          <div key={item.id} className={`card ${Number(item.existenciaActual) <= Number(item.existenciaMinima) ? 'border-red-200 bg-red-50' : ''}`}>
            <div className="flex justify-between items-start mb-2">
              <div>
                <p className="font-medium text-sm">{item.producto?.descripcionCorta}</p>
                <p className="text-xs text-gray-500 font-mono">{item.producto?.codigoInterno}</p>
              </div>
              <span className={`text-lg font-bold ${Number(item.existenciaActual) <= Number(item.existenciaMinima) ? 'text-red-600' : 'text-green-600'}`}>
                {Number(item.existenciaActual).toFixed(0)}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-500 mb-3">
              <span>{item.almacen?.nombre}</span>
              {Number(item.existenciaActual) <= Number(item.puntoReorden) && Number(item.puntoReorden) > 0 && (
                <span className="badge-warning flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> Reorden</span>
              )}
            </div>
            <div className="flex gap-2">
              <button onClick={() => { setAdjProductoId(item.productoId); setAlmacenSel(item.almacenId); setAdjAplicaLote(!!item.producto?.aplicaLote); setAdjLoteId(''); setShowAdjust(true); }} className="text-xs btn-secondary py-1">Ajustar</button>
              <button onClick={() => { setTransProductoId(item.productoId); setAlmacenSel(item.almacenId); setTransDestino(''); setShowTransfer(true); }} className="text-xs btn-secondary py-1">Traspasar</button>
            </div>
          </div>
        ))}
      </div>

      {showAdjust && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowAdjust(false)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-4">Ajuste de Inventario</h3>
            <div className="space-y-3">
              <select value={adjTipo} onChange={(e) => { setAdjTipo(e.target.value); setAdjLoteId(''); }} className="input-field">
                <option value="AJUSTE_POSITIVO">Entrada (Ajuste +)</option>
                <option value="AJUSTE_NEGATIVO">Salida (Ajuste -)</option>
              </select>
              {adjAplicaLote && (
                <select aria-label="Lote" value={adjLoteId} onChange={(e) => setAdjLoteId(e.target.value ? Number(e.target.value) : '')} className="input-field">
                  <option value="">{adjTipo === 'AJUSTE_NEGATIVO' ? 'Lote sin elegir (sale el que caduca antes)' : 'Lote sin elegir (entra sin lote)'}</option>
                  {lotesAjuste?.map((l: any) => (
                    <option key={l.id} value={l.id}>{l.numeroLote} · {Number(l.cantidadActual)}{l.fechaCaducidad ? ` · caduca ${String(l.fechaCaducidad).slice(0, 10)}` : ''}</option>
                  ))}
                </select>
              )}
              <input type="number" step="0.001" placeholder="Cantidad" value={adjCantidad} onChange={(e) => setAdjCantidad(e.target.value)} className="input-field" />
              <input type="text" placeholder="Observaciones" value={adjObs} onChange={(e) => setAdjObs(e.target.value)} className="input-field" />
              <button onClick={handleAdjust} className="btn-primary w-full" disabled={adjustMutation.isPending}>
                {adjustMutation.isPending ? 'Procesando...' : 'Registrar Ajuste'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showTransfer && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowTransfer(false)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-4">Traspaso entre Almacenes</h3>
            <div className="space-y-3">
              <select value={transDestino} onChange={(e) => setTransDestino(e.target.value ? Number(e.target.value) : '')} className="input-field">
                <option value="">Seleccionar destino</option>
                {warehouses?.filter((w: any) => w.id !== almacenSel).map((w: any) => <option key={w.id} value={w.id}>{w.nombre}</option>)}
              </select>
              <input type="number" step="0.001" placeholder="Cantidad" value={transCantidad} onChange={(e) => setTransCantidad(e.target.value)} className="input-field" />
              <button onClick={handleTransfer} className="btn-primary w-full" disabled={transferMutation.isPending}>
                {transferMutation.isPending ? 'Procesando...' : 'Realizar Traspaso'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
