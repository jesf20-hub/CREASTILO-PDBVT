import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { cartaPorteApi, cfdiApi } from '@/services/api';
import { Plus, Eye, FileText, X, GripVertical } from 'lucide-react';
import toast from 'react-hot-toast';

const emptyUbicacion = (tipo: 'Origen' | 'Destino') => ({
  tipoUbicacion: tipo,
  estado: '',
  cp: '',
  calle: '',
  colonia: '',
  municipio: '',
});

const emptyMercancia = () => ({
  descripcion: '',
  cantidad: 0,
  pesoKg: 0,
  valorMercancia: 0,
});

const emptyVehiculo = () => ({
  placa: '',
  nombreTransportista: '',
  rfcTransportista: '',
  nombreConductor: '',
  rfcConductor: '',
});

export default function CartaPortePage() {
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [showDetail, setShowDetail] = useState<any>(null);
  const [cfdiId, setCfdiId] = useState<number | ''>('');
  const [ubicaciones, setUbicaciones] = useState([emptyUbicacion('Origen'), emptyUbicacion('Destino')]);
  const [mercancias, setMercancias] = useState([emptyMercancia()]);
  const [vehiculo, setVehiculo] = useState(emptyVehiculo());
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['carta-porte', page],
    queryFn: () => cartaPorteApi.list({ page, limit: 20 }).then((r) => r.data),
  });

  const { data: invoicesData } = useQuery({
    queryKey: ['cfdi-invoices-dd'],
    queryFn: () => cfdiApi.invoices({ page: 1, limit: 500 }).then((r) => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (d: any) => cartaPorteApi.create(d),
    onSuccess: () => {
      toast.success('Carta Porte creada');
      setShowCreate(false);
      resetForm();
      queryClient.invalidateQueries({ queryKey: ['carta-porte'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear'),
  });

  const resetForm = () => {
    setCfdiId('');
    setUbicaciones([emptyUbicacion('Origen'), emptyUbicacion('Destino')]);
    setMercancias([emptyMercancia()]);
    setVehiculo(emptyVehiculo());
  };

  const handleCreate = () => {
    if (!cfdiId) return toast.error('Seleccione un CFDI');
    const ori = ubicaciones.find((u) => u.tipoUbicacion === 'Origen');
    const dest = ubicaciones.find((u) => u.tipoUbicacion === 'Destino');
    if (!ori?.estado || !ori?.cp || !dest?.estado || !dest?.cp) return toast.error('Complete origen y destino (estado, cp)');
    if (!mercancias.some((m) => m.descripcion && m.cantidad > 0)) return toast.error('Agregue al menos una mercancia con descripcion y cantidad');
    createMutation.mutate({
      cfdiId: Number(cfdiId),
      ubicaciones,
      mercancias: mercancias.filter((m) => m.descripcion),
      vehiculo: vehiculo.placa ? vehiculo : undefined,
    });
  };

  const handleView = async (cp: any) => {
    try {
      const r = await cartaPorteApi.getByCfdi(cp.cfdiId);
      setShowDetail(r.data);
    } catch {
      toast.error('Error al cargar detalle');
    }
  };

  const updateUbicacion = (idx: number, field: string, value: string) => {
    setUbicaciones((prev) => prev.map((u, i) => (i === idx ? { ...u, [field]: value } : u)));
  };

  const updateMercancia = (idx: number, field: string, value: any) => {
    setMercancias((prev) => prev.map((m, i) => (i === idx ? { ...m, [field]: field === 'descripcion' ? value : Number(value) || 0 } : m)));
  };

  const addMercancia = () => setMercancias((prev) => [...prev, emptyMercancia()]);
  const removeMercancia = (idx: number) => {
    if (mercancias.length <= 1) return;
    setMercancias((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Cartas Porte</h1>
        <button onClick={() => setShowCreate(!showCreate)} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nueva Carta Porte
        </button>
      </div>

      {showCreate && (
        <div className="card space-y-6">
          <h3 className="font-semibold flex items-center gap-2"><FileText className="w-5 h-5" /> Crear Carta Porte</h3>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">CFDI Asociado</label>
            <select
              value={cfdiId}
              onChange={(e) => setCfdiId(e.target.value ? Number(e.target.value) : '')}
              className="input-field"
            >
              <option value="">Seleccionar CFDI...</option>
              {(invoicesData?.data || []).map((f: any) => (
                <option key={f.id} value={f.id}>{f.uuid} - {f.serie}{f.folio}</option>
              ))}
            </select>
          </div>

          <div>
            <h4 className="font-medium text-sm mb-3 text-gray-600">Ubicaciones</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {ubicaciones.map((u, idx) => (
                <div key={idx} className="border rounded-lg p-4 space-y-2">
                  <h5 className="font-semibold text-sm text-primary-700">{u.tipoUbicacion}</h5>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs text-gray-500">Estado *</label>
                      <input
                        type="text"
                        value={u.estado}
                        onChange={(e) => updateUbicacion(idx, 'estado', e.target.value)}
                        className="input-field text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500">CP *</label>
                      <input
                        type="text"
                        value={u.cp}
                        onChange={(e) => updateUbicacion(idx, 'cp', e.target.value)}
                        className="input-field text-sm"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-xs text-gray-500">Calle</label>
                      <input
                        type="text"
                        value={u.calle || ''}
                        onChange={(e) => updateUbicacion(idx, 'calle', e.target.value)}
                        className="input-field text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500">Colonia</label>
                      <input
                        type="text"
                        value={u.colonia || ''}
                        onChange={(e) => updateUbicacion(idx, 'colonia', e.target.value)}
                        className="input-field text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500">Municipio</label>
                      <input
                        type="text"
                        value={u.municipio || ''}
                        onChange={(e) => updateUbicacion(idx, 'municipio', e.target.value)}
                        className="input-field text-sm"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-3">
              <h4 className="font-medium text-sm text-gray-600">Mercancías</h4>
              <button type="button" onClick={addMercancia} className="text-xs btn-secondary py-1">+ Agregar</button>
            </div>
            <div className="space-y-3">
              {mercancias.map((m, idx) => (
                <div key={idx} className="flex gap-2 items-start border rounded-lg p-3">
                  <GripVertical className="w-4 h-4 text-gray-400 mt-2 flex-shrink-0" />
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 flex-1">
                    <div className="col-span-2">
                      <input
                        type="text"
                        placeholder="Descripción *"
                        value={m.descripcion}
                        onChange={(e) => updateMercancia(idx, 'descripcion', e.target.value)}
                        className="input-field text-sm"
                      />
                    </div>
                    <div>
                      <input
                        type="number"
                        placeholder="Cantidad"
                        min={0}
                        step="any"
                        value={m.cantidad}
                        onChange={(e) => updateMercancia(idx, 'cantidad', e.target.value)}
                        className="input-field text-sm"
                      />
                    </div>
                    <div className="flex gap-1">
                      <input
                        type="number"
                        placeholder="Peso (kg)"
                        min={0}
                        step="any"
                        value={m.pesoKg}
                        onChange={(e) => updateMercancia(idx, 'pesoKg', e.target.value)}
                        className="input-field text-sm flex-1"
                      />
                      <button onClick={() => removeMercancia(idx)} className="text-red-500 hover:text-red-700 flex-shrink-0">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div>
                      <input
                        type="number"
                        placeholder="Valor $"
                        min={0}
                        step="any"
                        value={m.valorMercancia}
                        onChange={(e) => updateMercancia(idx, 'valorMercancia', e.target.value)}
                        className="input-field text-sm"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h4 className="font-medium text-sm mb-3 text-gray-600">Vehículo</h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-gray-500">Placa</label>
                <input
                  type="text"
                  value={vehiculo.placa}
                  onChange={(e) => setVehiculo({ ...vehiculo, placa: e.target.value })}
                  className="input-field text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500">Nombre Transportista</label>
                <input
                  type="text"
                  value={vehiculo.nombreTransportista}
                  onChange={(e) => setVehiculo({ ...vehiculo, nombreTransportista: e.target.value })}
                  className="input-field text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500">RFC Transportista</label>
                <input
                  type="text"
                  value={vehiculo.rfcTransportista}
                  onChange={(e) => setVehiculo({ ...vehiculo, rfcTransportista: e.target.value })}
                  className="input-field text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500">Nombre Conductor</label>
                <input
                  type="text"
                  value={vehiculo.nombreConductor}
                  onChange={(e) => setVehiculo({ ...vehiculo, nombreConductor: e.target.value })}
                  className="input-field text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500">RFC Conductor</label>
                <input
                  type="text"
                  value={vehiculo.rfcConductor}
                  onChange={(e) => setVehiculo({ ...vehiculo, rfcConductor: e.target.value })}
                  className="input-field text-sm"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button onClick={() => { setShowCreate(false); resetForm(); }} className="btn-secondary">Cancelar</button>
            <button onClick={handleCreate} className="btn-primary" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creando...' : 'Crear Carta Porte'}
            </button>
          </div>
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">CFDI UUID</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Total Mercancías</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Vehículo Placa</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={5} className="text-center py-8 text-gray-400">Cargando...</td></tr>
            ) : (
              data?.data?.map((cp: any) => (
                <tr key={cp.id} className="hover:bg-gray-50 text-sm">
                  <td className="px-4 py-3 font-mono text-xs">{cp.cfdi?.uuid?.substring(0, 12)}...</td>
                  <td className="px-4 py-3 text-center">{cp._count?.mercancias ?? 0}</td>
                  <td className="px-4 py-3 font-mono">{cp.vehiculo?.placa || '-'}</td>
                  <td className="px-4 py-3 text-right text-gray-500">{new Date(cp.createdAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-center">
                    <button onClick={() => handleView(cp)} className="text-primary-600 hover:text-primary-800" title="Ver detalle">
                      <Eye className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {data?.totalPages > 1 && (
        <div className="flex justify-center gap-2">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="btn-secondary text-sm"
          >
            Anterior
          </button>
          <span className="text-sm text-gray-500 py-2">
            Página {data?.page || page} de {data?.totalPages || 1}
          </span>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={page >= (data?.totalPages || 1)}
            className="btn-secondary text-sm"
          >
            Siguiente
          </button>
        </div>
      )}

      {showDetail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowDetail(null)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold text-lg">Carta Porte #{showDetail.id}</h3>
              <button onClick={() => setShowDetail(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-sm text-gray-500 mb-4 space-y-1">
              <p>CFDI: <span className="font-mono text-gray-700">{showDetail.cfdi?.uuid}</span></p>
              <p>Versión: {showDetail.version}</p>
              <p>Fecha: {new Date(showDetail.createdAt).toLocaleString()}</p>
            </div>

            <div className="mb-4">
              <h4 className="font-medium text-sm mb-2 text-gray-600">Ubicaciones</h4>
              <div className="grid grid-cols-2 gap-3">
                {showDetail.ubicaciones?.map((u: any) => (
                  <div key={u.id} className="border rounded-lg p-3 text-sm space-y-1">
                    <span className={`text-xs font-bold px-2 py-0.5 rounded ${u.tipoUbicacion === 'Origen' ? 'bg-blue-100 text-blue-700' : 'bg-green-100 text-green-700'}`}>
                      {u.tipoUbicacion}
                    </span>
                    <p>Estado: {u.estado} | CP: {u.cp}</p>
                    {u.calle && <p>Calle: {u.calle}</p>}
                    {u.colonia && <p>Colonia: {u.colonia}</p>}
                    {u.municipio && <p>Municipio: {u.municipio}</p>}
                  </div>
                ))}
              </div>
            </div>

            <div className="mb-4">
              <h4 className="font-medium text-sm mb-2 text-gray-600">Mercancías</h4>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-2">Descripción</th>
                    <th className="text-right py-2">Cantidad</th>
                    <th className="text-right py-2">Peso (kg)</th>
                    <th className="text-right py-2">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {showDetail.mercancias?.map((m: any) => (
                    <tr key={m.id} className="border-b">
                      <td className="py-2">{m.descripcion}</td>
                      <td className="py-2 text-right">{Number(m.cantidad)}</td>
                      <td className="py-2 text-right">{Number(m.pesoKg)}</td>
                      <td className="py-2 text-right font-medium">${Number(m.valorMercancia).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {showDetail.vehiculo && (
              <div>
                <h4 className="font-medium text-sm mb-2 text-gray-600">Vehículo</h4>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <p><span className="text-gray-400">Placa:</span> {showDetail.vehiculo.placa}</p>
                  <p><span className="text-gray-400">Transportista:</span> {showDetail.vehiculo.nombreTransportista || '-'}</p>
                  <p><span className="text-gray-400">RFC Transp:</span> {showDetail.vehiculo.rfcTransportista || '-'}</p>
                  <p><span className="text-gray-400">Conductor:</span> {showDetail.vehiculo.nombreConductor || '-'}</p>
                  <p><span className="text-gray-400">RFC Cond:</span> {showDetail.vehiculo.rfcConductor || '-'}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
