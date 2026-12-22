import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { pedidosApi, clientsApi, usersApi, productsApi, sucursalesApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { Search, Plus, X, ShoppingCart, ArrowRightLeft, Truck } from 'lucide-react';
import toast from 'react-hot-toast';
import { usePreciosLista } from '@/hooks/usePreciosLista';

const ESTATUS_COLORS: Record<string, string> = {
  PENDIENTE: 'bg-yellow-100 text-yellow-800',
  EN_RUTA: 'bg-blue-100 text-blue-800',
  CONVERTIDO: 'bg-green-100 text-green-800',
  CANCELADO: 'bg-red-100 text-red-800',
  ENTREGADO: 'bg-purple-100 text-purple-800',
  ENTREGADO_PARCIAL: 'bg-orange-100 text-orange-800',
};

export default function PedidosPage() {
  const [page, setPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const [estatusFilter, setEstatusFilter] = useState('');
  const [vendedorFilter, setVendedorFilter] = useState('');
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);

  const { data, isLoading } = useQuery({
    queryKey: ['pedidos', page, estatusFilter, vendedorFilter],
    queryFn: () => pedidosApi.list({ page, limit: 20, estatus: estatusFilter || undefined, vendedorId: vendedorFilter || undefined }),
  });

  const pedidos = (data as any)?.data || [];
  const total = (data as any)?.total || 0;
  const totalPages = (data as any)?.totalPages || 1;

  const convertirMutation = useMutation({
    mutationFn: (id: number) => pedidosApi.convertir(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pedidos'] });
      toast.success('Pedido convertido a venta');
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error al convertir'),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="page-title">Pedidos (Pre-Venta)</h1>
        <button onClick={() => setShowModal(true)} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nuevo Pedido
        </button>
      </div>

      <div className="flex gap-4 flex-wrap">
        <select value={estatusFilter} onChange={(e) => { setEstatusFilter(e.target.value); setPage(1); }} className="input max-w-[200px]">
          <option value="">Todos estatus</option>
          <option value="PENDIENTE">Pendiente</option>
          <option value="EN_RUTA">En Ruta</option>
          <option value="CONVERTIDO">Convertido</option>
          <option value="ENTREGADO">Entregado</option>
          <option value="ENTREGADO_PARCIAL">Entregado parcial</option>
          <option value="CANCELADO">Cancelado</option>
        </select>
        {user?.roles?.some((r: any) => r.nombre?.toLowerCase() === 'admin' || r.nivel <= 1) && (
          <VendedorSelector value={vendedorFilter} onChange={(v) => { setVendedorFilter(v); setPage(1); }} />
        )}
      </div>

      {isLoading ? (
        <div className="text-center py-12 text-gray-400">Cargando...</div>
      ) : (
        <div className="card p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="text-left px-4 py-3">Folio</th>
                <th className="text-left px-4 py-3">Cliente</th>
                <th className="text-left px-4 py-3">Vendedor</th>
                <th className="text-center px-4 py-3">Estatus</th>
                <th className="text-right px-4 py-3">Total</th>
                <th className="text-right px-4 py-3">Fecha Pedido</th>
                <th className="text-right px-4 py-3">Fecha Entrega</th>
                <th className="text-center px-4 py-3">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {pedidos.length === 0 && (
                <tr><td colSpan={8} className="text-center py-8 text-gray-400">Sin pedidos registrados</td></tr>
              )}
              {pedidos.map((p: any) => (
                <tr key={p.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono font-medium">{p.folio}</td>
                  <td className="px-4 py-3">{p.cliente?.razonSocial || p.cliente?.nombreComercial || '-'}</td>
                  <td className="px-4 py-3">{p.vendedor?.nombre} {p.vendedor?.apellidos}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ESTATUS_COLORS[p.estatus] || 'bg-gray-100'}`}>{p.estatus}</span>
                  </td>
                  <td className="px-4 py-3 text-right font-medium">${Number(p.total).toFixed(2)}</td>
                  <td className="px-4 py-3 text-right text-gray-500">{new Date(p.fechaPedido).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-right text-gray-500">{p.fechaEntrega ? new Date(p.fechaEntrega).toLocaleDateString() : '-'}</td>
                  <td className="px-4 py-3 text-center">
                    <div className="flex items-center justify-center gap-1">
                      {/* Los pedidos en reparto se venden al entregarlos (Rutas de reparto). */}
                      {p.estatus === 'PENDIENTE' && (
                        <button
                          onClick={() => { if (confirm('¿Convertir pedido a venta?')) convertirMutation.mutate(p.id); }}
                          className="p-1.5 rounded hover:bg-green-100 text-green-600"
                          title="Convertir a venta"
                          disabled={convertirMutation.isPending}
                        >
                          <ArrowRightLeft className="w-4 h-4" />
                        </button>
                      )}
                      {p.venta && (
                        <span className="text-xs text-gray-500">Venta: {p.venta.folio}</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex justify-center gap-2 mt-4">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary text-sm">Anterior</button>
          <span className="px-3 py-1 text-sm text-gray-500">Página {page} de {totalPages}</span>
          <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} className="btn-secondary text-sm">Siguiente</button>
        </div>
      )}

      {showModal && <CreatePedidoModal onClose={() => setShowModal(false)} onCreated={() => { setShowModal(false); queryClient.invalidateQueries({ queryKey: ['pedidos'] }); }} />}
    </div>
  );
}

function VendedorSelector({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data } = useQuery({
    queryKey: ['users-select'],
    queryFn: () => usersApi.list({ limit: 200 }).then((r: any) => r.data || []),
  });
  const vendedores = (data || []).filter((u: any) => u.estatus === 'ACTIVO');
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="input max-w-[200px]">
      <option value="">Todos vendedores</option>
      {vendedores.map((v: any) => (
        <option key={v.id} value={v.id}>{v.nombre} {v.apellidos}</option>
      ))}
    </select>
  );
}

function CreatePedidoModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [clienteId, setClienteId] = useState<number | null>(null);
  const [clienteSearch, setClienteSearch] = useState('');
  const [showClientDropdown, setShowClientDropdown] = useState(false);
  const [vendedorId, setVendedorId] = useState<number | null>(null);
  const [sucursalId, setSucursalId] = useState<number | null>(null);
  const [fechaEntrega, setFechaEntrega] = useState('');
  const [direccionEntrega, setDireccionEntrega] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [showProductDropdown, setShowProductDropdown] = useState(false);

  const { data: clientsData } = useQuery({
    queryKey: ['clients-search', clienteSearch],
    queryFn: () => clientsApi.list({ search: clienteSearch, limit: 10 }).then((r: any) => r.data || []),
    enabled: clienteSearch.length >= 2,
  });

  const { data: productsData } = useQuery({
    queryKey: ['products-search', productSearch],
    queryFn: () => productsApi.list({ search: productSearch, limit: 10 }).then((r: any) => r.data || []),
    enabled: productSearch.length >= 2,
  });

  const { data: vendedoresData } = useQuery({
    queryKey: ['vendedores-all'],
    queryFn: () => usersApi.list({ limit: 200 }).then((r: any) => (r.data || []).filter((u: any) => u.estatus === 'ACTIVO')),
  });

  const { data: sucursalesData } = useQuery({
    queryKey: ['sucursales-all'],
    queryFn: () => sucursalesApi.list().then((r: any) => r.data || r),
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => pedidosApi.create(data),
    onSuccess: () => { toast.success('Pedido creado'); onCreated(); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error al crear pedido'),
  });

  const addItem = (producto: any) => {
    if (items.find((i) => i.productoId === producto.id)) {
      setItems((prev) => prev.map((i) => i.productoId === producto.id ? { ...i, cantidad: i.cantidad + 1 } : i));
    } else {
      setItems((prev) => [...prev, { productoId: producto.id, descripcionCorta: producto.descripcionCorta, precioUnitario: Number(producto.precioMayoreo || producto.precioMenudeo || 0), cantidad: 1 }]);
    }
    setProductSearch('');
    setShowProductDropdown(false);
  };

  const updateItem = (idx: number, field: string, value: any) => {
    setItems((prev) => prev.map((item, i) => i === idx ? { ...item, [field]: field === 'precioUnitario' || field === 'cantidad' ? Number(value) : value, ...(field === 'precioUnitario' ? { precioManual: true, origenPrecio: 'Precio a mano' } : {}) } : item));
  };

  // Precio de la lista del cliente; sin lista, mayoreo como antes (ADR-014).
  usePreciosLista(clienteId, items, setItems, 'MAYOREO');

  const removeItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const totalItems = items.reduce((s, i) => s + i.precioUnitario * i.cantidad, 0);

  const handleSubmit = () => {
    if (!clienteId || !vendedorId || !sucursalId || items.length === 0) {
      toast.error('Complete todos los campos y agregue al menos un producto');
      return;
    }
    createMutation.mutate({
      clienteId,
      vendedorId,
      sucursalId,
      fechaEntrega: fechaEntrega || undefined,
      direccionEntrega: direccionEntrega || undefined,
      observaciones: observaciones || undefined,
      detalles: items.map((i) => ({ productoId: i.productoId, cantidad: i.cantidad, precioUnitario: i.precioUnitario })),
    });
  };

  const selectedClient = clientsData?.find((c: any) => c.id === clienteId);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-bold">Nuevo Pedido (Pre-Venta)</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-gray-100"><X className="w-5 h-5" /></button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <div className="relative">
            <label className="block text-sm font-medium text-gray-700 mb-1">Cliente</label>
            <input
              type="text"
              placeholder="Buscar cliente..."
              value={clienteSearch}
              onChange={(e) => { setClienteSearch(e.target.value); setShowClientDropdown(true); }}
              onFocus={() => setShowClientDropdown(true)}
              className="input w-full"
            />
            {selectedClient && <p className="text-sm text-green-600 mt-1">{selectedClient.razonSocial || selectedClient.nombreComercial}</p>}
            {showClientDropdown && clientsData && clientsData.length > 0 && (
              <div className="absolute z-20 mt-1 w-full bg-white border rounded-lg shadow-lg max-h-40 overflow-y-auto">
                {clientsData.map((c: any) => (
                  <button
                    key={c.id}
                    onClick={() => { setClienteId(c.id); setClienteSearch(c.razonSocial || c.nombreComercial || ''); setShowClientDropdown(false); }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50"
                  >
                    {c.razonSocial || c.nombreComercial} <span className="text-gray-400 text-xs">({c.codigo})</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Vendedor</label>
            <select value={vendedorId || ''} onChange={(e) => setVendedorId(Number(e.target.value) || null)} className="input w-full">
              <option value="">Seleccionar...</option>
              {(vendedoresData || []).map((v: any) => (
                <option key={v.id} value={v.id}>{v.nombre} {v.apellidos}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Sucursal</label>
            <select value={sucursalId || ''} onChange={(e) => setSucursalId(Number(e.target.value) || null)} className="input w-full">
              <option value="">Seleccionar...</option>
              {(sucursalesData || []).map((s: any) => (
                <option key={s.id} value={s.id}>{s.nombre}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Fecha Entrega</label>
            <input type="date" value={fechaEntrega} onChange={(e) => setFechaEntrega(e.target.value)} className="input w-full" />
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Dirección de Entrega</label>
            <input type="text" value={direccionEntrega} onChange={(e) => setDireccionEntrega(e.target.value)} className="input w-full" placeholder="Opcional" />
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Observaciones</label>
            <textarea value={observaciones} onChange={(e) => setObservaciones(e.target.value)} className="input w-full" rows={2} placeholder="Opcional" />
          </div>
        </div>

        <div className="border-t pt-4">
          <h3 className="text-sm font-semibold mb-3">Productos</h3>
          <div className="relative mb-3">
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Buscar producto por nombre o código..."
                value={productSearch}
                onChange={(e) => { setProductSearch(e.target.value); setShowProductDropdown(true); }}
                onFocus={() => setShowProductDropdown(true)}
                className="input flex-1"
              />
            </div>
            {showProductDropdown && productsData && productsData.length > 0 && (
              <div className="absolute z-20 mt-1 w-full bg-white border rounded-lg shadow-lg max-h-48 overflow-y-auto">
                {productsData.map((p: any) => (
                  <button
                    key={p.id}
                    onClick={() => addItem(p)}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex justify-between"
                  >
                    <span>{p.descripcionCorta}</span>
                    <span className="text-gray-400 text-xs">{p.codigoInterno}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {items.length > 0 && (
            <div className="border rounded-lg overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="text-left px-3 py-2">Producto</th>
                    <th className="text-right px-3 py-2 w-24">Cantidad</th>
                    <th className="text-right px-3 py-2 w-28">P. Unitario</th>
                    <th className="text-right px-3 py-2 w-24">Subtotal</th>
                    <th className="w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2">{item.descripcionCorta}</td>
                      <td className="px-3 py-2">
                        <input type="number" min="0.001" step="0.001" value={item.cantidad} onChange={(e) => updateItem(idx, 'cantidad', e.target.value)} className="input text-right w-full py-1" />
                      </td>
                      <td className="px-3 py-2">
                        <input type="number" min="0" step="0.01" value={item.precioUnitario} onChange={(e) => updateItem(idx, 'precioUnitario', e.target.value)} className="input text-right w-full py-1" />
                        {item.origenPrecio && <div className="text-[10px] text-primary-600 text-right truncate" title={item.origenPrecio}>{item.origenPrecio}</div>}
                      </td>
                      <td className="px-3 py-2 text-right font-mono">${(item.precioUnitario * item.cantidad).toFixed(2)}</td>
                      <td className="px-3 py-2">
                        <button onClick={() => removeItem(idx)} className="text-red-500 hover:text-red-700"><X className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-between items-center mt-4 pt-4 border-t">
            <span className="text-sm text-gray-500">{items.length} producto(s)</span>
            <div className="text-right">
              <p className="text-sm text-gray-500">Total</p>
              <p className="text-xl font-bold text-primary-600">${totalItems.toFixed(2)}</p>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-6 pt-4 border-t">
          <button onClick={onClose} className="btn-secondary">Cancelar</button>
          <button onClick={handleSubmit} disabled={createMutation.isPending} className="btn-primary flex items-center gap-2">
            <ShoppingCart className="w-4 h-4" /> {createMutation.isPending ? 'Creando...' : 'Crear Pedido'}
          </button>
        </div>
      </div>
    </div>
  );
}
