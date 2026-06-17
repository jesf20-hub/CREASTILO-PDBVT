import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { Plus, X, BarChart3, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export default function PresupuestosPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const [compareId, setCompareId] = useState<number | null>(null);
  const [form, setForm] = useState({
    centroCostoId: '' as number | '',
    nombre: '',
    ejercicio: new Date().getFullYear(),
    mes: new Date().getMonth() + 1,
    responsableId: '' as number | '',
    lineas: [] as { cuentaId: number | ''; nombre: string; montoPresupuesto: number }[],
  });

  const { data, isLoading } = useQuery({
    queryKey: ['presupuestos', page],
    queryFn: () => api.get('/presupuestos', { params: { page, limit: 20 } }).then((r) => r.data),
  });

  const { data: centrosCosto } = useQuery({
    queryKey: ['centros-costo'],
    queryFn: () => api.get('/presupuestos/centros-costo').then((r) => r.data),
  });

  const { data: users } = useQuery({
    queryKey: ['users-dropdown'],
    queryFn: () => api.get('/users', { params: { limit: 500 } }).then((r) => r.data),
  });

  const { data: cuentas } = useQuery({
    queryKey: ['cuentas-contables'],
    queryFn: () => api.get('/contable/cuentas').then((r) => r.data),
  });

  const { data: comparar, isLoading: compareLoading } = useQuery({
    queryKey: ['presupuesto-comparar', compareId],
    queryFn: () => api.get(`/presupuestos/${compareId}/comparar`).then((r) => r.data),
    enabled: !!compareId,
  });

  const createMutation = useMutation({
    mutationFn: (payload: any) => api.post('/presupuestos', payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['presupuestos'] });
      toast.success('Presupuesto creado');
      setShowModal(false);
      resetForm();
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error al crear'),
  });

  const resetForm = () => {
    setForm({
      centroCostoId: '',
      nombre: '',
      ejercicio: new Date().getFullYear(),
      mes: new Date().getMonth() + 1,
      responsableId: '',
      lineas: [],
    });
  };

  const addLinea = () => {
    setForm({
      ...form,
      lineas: [...form.lineas, { cuentaId: '', nombre: '', montoPresupuesto: 0 }],
    });
  };

  const removeLinea = (idx: number) => {
    setForm({ ...form, lineas: form.lineas.filter((_, i) => i !== idx) });
  };

  const updateLinea = (idx: number, field: string, value: any) => {
    const updated = [...form.lineas];
    (updated[idx] as any)[field] = value;

    if (field === 'cuentaId' && cuentas) {
      const cuenta = (Array.isArray(cuentas) ? cuentas : cuentas?.data || []).find(
        (c: any) => c.id === value
      );
      if (cuenta) updated[idx].nombre = cuenta.nombre || cuenta.codigo || '';
    }

    setForm({ ...form, lineas: updated });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.centroCostoId || !form.nombre || !form.ejercicio || !form.mes || form.lineas.length === 0) {
      return toast.error('Complete todos los campos requeridos y agregue al menos una linea');
    }
    const payload = {
      centroCostoId: Number(form.centroCostoId),
      nombre: form.nombre,
      ejercicio: form.ejercicio,
      mes: form.mes,
      responsableId: form.responsableId ? Number(form.responsableId) : undefined,
      lineas: form.lineas.map((l) => ({
        cuentaId: Number(l.cuentaId),
        nombre: l.nombre,
        montoPresupuesto: l.montoPresupuesto,
      })),
    };
    createMutation.mutate(payload);
  };

  const presupuestos = Array.isArray(data?.data) ? data.data : data?.data || [];

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2"><BarChart3 className="w-6 h-6" /> Presupuestos</h1>
        <button onClick={() => { resetForm(); setShowModal(true); }} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nuevo Presupuesto
        </button>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Nombre</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Centro Costo</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Ejercicio/Mes</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Responsable</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Presupuestado</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Ejecutado</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={7} className="text-center py-8 text-gray-400">Cargando...</td></tr>
            ) : presupuestos.length === 0 ? (
              <tr><td colSpan={7} className="text-center py-8 text-gray-400">Sin presupuestos registrados</td></tr>
            ) : (
              presupuestos.map((p: any) => (
                <tr key={p.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-medium">{p.nombre}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{p.centroCosto?.nombre || '-'}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{p.ejercicio} / {MESES[p.mes - 1] || p.mes}</td>
                  <td className="px-4 py-3 text-sm">{p.responsable?.nombre} {p.responsable?.apellidos || ''}</td>
                  <td className="px-4 py-3 text-sm text-right font-medium">${Number(p.totalPresupuesto || 0).toLocaleString()}</td>
                  <td className="px-4 py-3 text-sm text-right font-medium">${Number(p.totalEjecutado || 0).toLocaleString()}</td>
                  <td className="px-4 py-3 text-center">
                    <button onClick={() => setCompareId(p.id)} className="btn-secondary text-xs py-1">
                      Comparar
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {data && (
        <div className="flex justify-between items-center text-sm text-gray-500">
          <span>{(data.total || 0)} registros | Pagina {page} de {data.totalPages || 1}</span>
          <div className="flex gap-2">
            <button onClick={() => setPage(Math.max(1, page - 1))} disabled={page <= 1} className="btn-secondary text-xs py-1 px-3 disabled:opacity-40">Anterior</button>
            <button onClick={() => setPage(Math.min(data.totalPages || 1, page + 1))} disabled={page >= (data.totalPages || 1)} className="btn-secondary text-xs py-1 px-3 disabled:opacity-40">Siguiente</button>
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 overflow-y-auto py-8">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl p-6 mx-4">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">Nuevo Presupuesto</h2>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Centro de Costo *</label>
                  <select className="input-field" value={form.centroCostoId} onChange={(e) => setForm({ ...form, centroCostoId: e.target.value ? Number(e.target.value) : '' })} required>
                    <option value="">Seleccionar centro de costo</option>
                    {(Array.isArray(centrosCosto) ? centrosCosto : centrosCosto?.data || []).map((cc: any) => (
                      <option key={cc.id} value={cc.id}>{cc.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label>
                  <input type="text" className="input-field" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Ejercicio *</label>
                  <input type="number" className="input-field" value={form.ejercicio} onChange={(e) => setForm({ ...form, ejercicio: parseInt(e.target.value) || new Date().getFullYear() })} required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Mes *</label>
                  <select className="input-field" value={form.mes} onChange={(e) => setForm({ ...form, mes: parseInt(e.target.value) })} required>
                    {MESES.map((m, i) => <option key={i + 1} value={i + 1}>{m}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Responsable</label>
                  <select className="input-field" value={form.responsableId} onChange={(e) => setForm({ ...form, responsableId: e.target.value ? Number(e.target.value) : '' })}>
                    <option value="">Seleccionar responsable</option>
                    {(Array.isArray(users?.data) ? users.data : users?.data || []).map((u: any) => (
                      <option key={u.id} value={u.id}>{u.nombre} {u.apellidos}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="text-sm font-medium text-gray-700">Lineas de Presupuesto *</label>
                  <button type="button" onClick={addLinea} className="text-primary-600 text-sm hover:text-primary-800 font-medium">
                    + Agregar Linea
                  </button>
                </div>
                {form.lineas.length === 0 && (
                  <p className="text-sm text-gray-400 py-2">No hay lineas. Haga clic en "Agregar Linea".</p>
                )}
                {form.lineas.map((linea, idx) => (
                  <div key={idx} className="flex gap-2 items-start mb-2 p-3 bg-gray-50 rounded-lg">
                    <div className="flex-1">
                      <label className="block text-xs text-gray-500 mb-1">Cuenta Contable</label>
                      <select className="input-field text-sm" value={linea.cuentaId} onChange={(e) => updateLinea(idx, 'cuentaId', e.target.value ? Number(e.target.value) : '')} required>
                        <option value="">Seleccionar cuenta</option>
                        {(Array.isArray(cuentas) ? cuentas : cuentas?.data || []).map((c: any) => (
                          <option key={c.id} value={c.id}>{c.codigo} - {c.nombre}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex-1">
                      <label className="block text-xs text-gray-500 mb-1">Nombre</label>
                      <input type="text" className="input-field text-sm" value={linea.nombre} onChange={(e) => updateLinea(idx, 'nombre', e.target.value)} />
                    </div>
                    <div className="w-40">
                      <label className="block text-xs text-gray-500 mb-1">Monto</label>
                      <input type="number" step="0.01" className="input-field text-sm" value={linea.montoPresupuesto} onChange={(e) => updateLinea(idx, 'montoPresupuesto', parseFloat(e.target.value) || 0)} required />
                    </div>
                    <button type="button" onClick={() => removeLinea(idx)} className="mt-5 text-red-500 hover:text-red-700">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                {form.lineas.length > 0 && (
                  <div className="text-right text-sm font-semibold mt-2">
                    Total Presupuestado: ${form.lineas.reduce((s, l) => s + (l.montoPresupuesto || 0), 0).toLocaleString()}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={createMutation.isPending}>
                  {createMutation.isPending ? 'Creando...' : 'Crear Presupuesto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {compareId && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setCompareId(null)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-4xl max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold text-lg">Comparativa: Presupuesto vs Ejecutado</h3>
              <button onClick={() => setCompareId(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            {compareLoading ? (
              <p className="text-gray-400 text-center py-8">Cargando comparativa...</p>
            ) : comparar ? (
              <div>
                <div className="grid grid-cols-2 gap-4 mb-4 text-sm">
                  <div><span className="text-gray-500">Presupuesto:</span> {comparar.nombre}</div>
                  <div><span className="text-gray-500">Periodo:</span> {MESES[comparar.mes - 1]} {comparar.ejercicio}</div>
                  <div><span className="text-gray-500">Centro Costo:</span> {comparar.centroCosto?.nombre}</div>
                  <div>
                    <span className="text-gray-500">Total Presupuestado:</span>{' '}
                    <span className="font-medium">${Number(comparar.totalPresupuesto || 0).toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-gray-500">Total Ejecutado:</span>{' '}
                    <span className="font-medium">${Number(comparar.totalEjecutado || 0).toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-gray-500">Variacion:</span>{' '}
                    <span className={`font-medium ${Number(comparar.variacion || 0) >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                      ${Number(comparar.variacion || 0).toLocaleString()}
                    </span>
                  </div>
                </div>
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      <th className="text-left px-3 py-2 text-xs font-medium text-gray-500">Linea</th>
                      <th className="text-right px-3 py-2 text-xs font-medium text-gray-500">Presupuestado</th>
                      <th className="text-right px-3 py-2 text-xs font-medium text-gray-500">Ejecutado</th>
                      <th className="text-right px-3 py-2 text-xs font-medium text-gray-500">Variacion</th>
                      <th className="text-right px-3 py-2 text-xs font-medium text-gray-500">% Avance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(comparar.lineas || []).map((l: any, i: number) => (
                      <tr key={i} className="hover:bg-gray-50">
                        <td className="px-3 py-2 text-sm">{l.nombre || l.cuenta?.nombre || `Linea ${i + 1}`}</td>
                        <td className="px-3 py-2 text-sm text-right">${Number(l.presupuestado || 0).toLocaleString()}</td>
                        <td className="px-3 py-2 text-sm text-right">${Number(l.ejecutado || 0).toLocaleString()}</td>
                        <td className={`px-3 py-2 text-sm text-right font-medium ${Number(l.variacion || 0) >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          ${Number(l.variacion || 0).toLocaleString()}
                        </td>
                        <td className="px-3 py-2 text-sm text-right">
                          <div className="flex items-center justify-end gap-2">
                            <div className="w-20 bg-gray-200 rounded-full h-2">
                              <div
                                className={`h-2 rounded-full ${Number(l.porcentajeAvance || 0) > 100 ? 'bg-red-500' : Number(l.porcentajeAvance || 0) > 80 ? 'bg-yellow-500' : 'bg-green-500'}`}
                                style={{ width: `${Math.min(Number(l.porcentajeAvance || 0), 100)}%` }}
                              />
                            </div>
                            <span>{(Number(l.porcentajeAvance || 0)).toFixed(1)}%</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="text-right mt-4">
                  <span className="text-sm text-gray-500">
                    % Avance Global: <span className="font-semibold">{(Number(comparar.porcentajeAvanceGlobal || 0)).toFixed(1)}%</span>
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-gray-400 text-center py-8">Sin datos de comparativa</p>
            )}
            <button onClick={() => setCompareId(null)} className="btn-secondary mt-4">Cerrar</button>
          </div>
        </div>
      )}
    </div>
  );
}
