import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { Plus, Search, X, FileText, Trash2, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';

interface Movimiento {
  key: string;
  cuentaId: number | '';
  descripcion: string;
  debe: number;
  haber: number;
}

const hoyLocal = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

const ORIGENES: Record<string, string> = {
  VENTA: 'Venta', ABONO_CXC: 'Cobro', COSTO_DIA: 'Costo del día', RECEPCION: 'Recepción', FACTURA_PROV: 'Factura prov.',
  PAGO_CXP: 'Pago prov.', DEVOLUCION: 'Devolución', NOMINA: 'Nómina', MOV_BANCO: 'Banco', CIERRE: 'Cierre', REVERSA: 'Reversa',
};

function newMovimiento(): Movimiento {
  return { key: crypto.randomUUID(), cuentaId: '', descripcion: '', debe: 0, haber: 0 };
}

export default function PolizasPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const [tipoPolizaId, setTipoPolizaId] = useState<number | ''>('');
  const [concepto, setConcepto] = useState('');
  const [fecha, setFecha] = useState(hoyLocal());
  const [origen, setOrigen] = useState('');
  const [movimientos, setMovimientos] = useState<Movimiento[]>([newMovimiento()]);
  const [balanceError, setBalanceError] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['contable-polizas', search, origen, page],
    queryFn: () => api.get('/contable/polizas', { params: { search: search || undefined, origen: origen || undefined, page, limit: 20 } }).then((r) => r.data),
  });

  const { data: tiposPoliza } = useQuery({
    queryKey: ['contable-tipos-poliza'],
    queryFn: () => api.get('/contable/tipos-poliza').then((r) => r.data),
    enabled: showModal,
  });

  const { data: cuentas } = useQuery({
    queryKey: ['contable-cuentas-all'],
    queryFn: () => api.get('/contable/cuentas', { params: { limit: 500 } }).then((r) => r.data),
    enabled: showModal,
  });

  const createMutation = useMutation({
    mutationFn: (d: any) => api.post('/contable/polizas', d),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contable-polizas'] });
      toast.success('Póliza creada');
      resetForm();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear'),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: number) => api.post(`/contable/polizas/${id}/cancelar`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contable-polizas'] });
      queryClient.invalidateQueries({ queryKey: ['contable-balanza'] });
      toast.success('Póliza cancelada (si su periodo está cerrado se generó la reversa)');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al cancelar'),
  });

  const resetForm = () => {
    setShowModal(false);
    setTipoPolizaId('');
    setConcepto('');
    setFecha(hoyLocal());
    setMovimientos([newMovimiento()]);
    setBalanceError('');
  };

  const updateMovimiento = (idx: number, field: keyof Movimiento, value: any) => {
    setMovimientos((prev) => prev.map((m, i) => (i === idx ? { ...m, [field]: value } : m)));
  };

  const removeMovimiento = (idx: number) => {
    if (movimientos.length <= 1) return toast.error('La póliza debe tener al menos un movimiento');
    setMovimientos((prev) => prev.filter((_, i) => i !== idx));
  };

  const addMovimiento = () => {
    setMovimientos((prev) => [...prev, newMovimiento()]);
  };

  const totalDebe = movimientos.reduce((s, m) => s + (m.debe || 0), 0);
  const totalHaber = movimientos.reduce((s, m) => s + (m.haber || 0), 0);

  const checkBalance = () => {
    const diff = Math.abs(totalDebe - totalHaber);
    if (diff > 0.001) {
      setBalanceError(`La póliza no está balanceada. Diferencia: $${diff.toFixed(2)}`);
      return false;
    }
    if (totalDebe === 0 && totalHaber === 0) {
      setBalanceError('Debe registrar al menos un movimiento con importe');
      return false;
    }
    setBalanceError('');
    return true;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tipoPolizaId || !fecha) return toast.error('Seleccione tipo de póliza y fecha');
    if (!concepto) return toast.error('Ingrese el concepto de la póliza');
    if (movimientos.some((m) => !m.cuentaId)) return toast.error('Todos los movimientos deben tener cuenta');
    if (!checkBalance()) return;

    createMutation.mutate({
      tipoPolizaId: Number(tipoPolizaId),
      concepto,
      fecha,
      movimientos: movimientos.map((m) => ({
        cuentaId: Number(m.cuentaId),
        descripcion: m.descripcion || undefined,
        debe: m.debe || 0,
        haber: m.haber || 0,
      })),
    });
  };

  const tipoPolizaList = tiposPoliza?.data || tiposPoliza || [];
  const cuentasList = cuentas?.data || cuentas || [];
  const polizas = data?.data || data || [];

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Pólizas Contables</h1>
        <button onClick={() => { resetForm(); setShowModal(true); }} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nueva Póliza
        </button>
      </div>

      <div className="flex gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar por folio o concepto..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="input-field pl-10"
          />
        </div>
        <select className="input-field w-48" value={origen} onChange={(e) => { setOrigen(e.target.value); setPage(1); }}>
          <option value="">Todos los orígenes</option>
          <option value="MANUAL">Capturadas a mano</option>
          {Object.entries(ORIGENES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Folio</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Concepto</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Tipo</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Total Debe</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Total Haber</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={8} className="text-center py-8 text-gray-400">Cargando...</td></tr>
            ) : polizas.length === 0 ? (
              <tr><td colSpan={8} className="text-center py-8 text-gray-400">
                <FileText className="w-12 h-12 mx-auto mb-2 opacity-30" />
                Sin pólizas registradas
              </td></tr>
            ) : (
              polizas.map((p: any) => (
                <tr key={p.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-mono">{p.folio}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{String(p.fecha).slice(0, 10)}</td>
                  <td className="px-4 py-3 text-sm max-w-xs">
                    <div className="truncate">{p.concepto}</div>
                    <div className="text-xs text-gray-400">{p.origenTipo ? `Automática · ${ORIGENES[p.origenTipo] || p.origenTipo}` : 'Manual'}</div>
                  </td>
                  <td className="px-4 py-3 text-center text-sm text-gray-500">{p.tipoPoliza?.nombre || p.tipoPoliza?.codigo}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={p.anuladaAt ? 'badge-warning' : p.estatus === 'APLICADA' ? 'badge-success' : p.estatus === 'CANCELADA' ? 'badge-danger' : 'badge-gray'}>
                      {p.anuladaAt ? 'REVERTIDA' : p.estatus}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-right font-medium">${Number(p.totalDebe || 0).toFixed(2)}</td>
                  <td className="px-4 py-3 text-sm text-right font-medium">${Number(p.totalHaber || 0).toFixed(2)}</td>
                  <td className="px-4 py-3 text-center">
                    {p.estatus === 'APLICADA' && !p.anuladaAt && p.origenTipo !== 'REVERSA' && (
                      <button
                        onClick={() => {
                          const aviso = p.origenTipo ? '\n\nEs automática: si el documento sigue vivo, se volverá a generar al pulsar "Generar pólizas".' : '';
                          if (!confirm(`¿Cancelar la póliza ${p.folio}?${aviso}`)) return;
                          cancelMutation.mutate(p.id);
                        }}
                        className="text-xs text-red-600 hover:text-red-800"
                      >
                        Cancelar
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {data && (
        <div className="flex justify-between items-center text-sm text-gray-500">
          <span>Página {data.page || page} de {data.totalPages || 1} ({data.total || 0} registros)</span>
          <div className="flex gap-2">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary text-sm">Anterior</button>
            <button onClick={() => setPage((p) => p + 1)} disabled={page >= (data.totalPages || 1)} className="btn-secondary text-sm">Siguiente</button>
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-4xl p-6 mx-4 my-4">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">Nueva Póliza</h2>
              <button onClick={resetForm} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tipo de Póliza *</label>
                  <select className="input-field" value={tipoPolizaId} onChange={(e) => setTipoPolizaId(e.target.value ? Number(e.target.value) : '')}>
                    <option value="">Seleccionar...</option>
                    {tipoPolizaList.map((t: any) => (
                      <option key={t.id} value={t.id}>{t.codigo} - {t.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Fecha * <span className="text-xs text-gray-400">(define el periodo)</span></label>
                  <input type="date" className="input-field" value={fecha} onChange={(e) => setFecha(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Concepto *</label>
                <input type="text" className="input-field" required value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="Concepto de la póliza" />
              </div>

              <div className="border-t pt-4">
                <div className="flex justify-between items-center mb-2">
                  <h3 className="font-semibold text-sm">Movimientos</h3>
                  <button type="button" onClick={addMovimiento} className="text-sm text-primary-600 hover:text-primary-800 font-medium">
                    + Agregar Movimiento
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-gray-50">
                        <th className="text-left py-2 px-2 font-medium text-gray-500">Cuenta</th>
                        <th className="text-left py-2 px-2 font-medium text-gray-500">Descripción</th>
                        <th className="text-right py-2 px-2 font-medium text-gray-500 w-28">Debe</th>
                        <th className="text-right py-2 px-2 font-medium text-gray-500 w-28">Haber</th>
                        <th className="text-center py-2 px-2 font-medium text-gray-500 w-10"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {movimientos.map((m, idx) => (
                        <tr key={m.key} className="border-b">
                          <td className="py-2 px-2">
                            <select
                              className="input-field text-sm"
                              value={m.cuentaId}
                              onChange={(e) => updateMovimiento(idx, 'cuentaId', e.target.value ? Number(e.target.value) : '')}
                            >
                              <option value="">Seleccionar cuenta...</option>
                              {cuentasList.map((c: any) => (
                                <option key={c.id} value={c.id}>{c.codigo} - {c.nombre}</option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              className="input-field text-sm"
                              value={m.descripcion}
                              onChange={(e) => updateMovimiento(idx, 'descripcion', e.target.value)}
                              placeholder="Descripción"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              className="input-field text-sm text-right"
                              value={m.debe || ''}
                              onChange={(e) => updateMovimiento(idx, 'debe', parseFloat(e.target.value) || 0)}
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              className="input-field text-sm text-right"
                              value={m.haber || ''}
                              onChange={(e) => updateMovimiento(idx, 'haber', parseFloat(e.target.value) || 0)}
                            />
                          </td>
                          <td className="py-2 px-2 text-center">
                            <button type="button" onClick={() => removeMovimiento(idx)} className="text-red-400 hover:text-red-600">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="font-semibold bg-gray-50">
                        <td colSpan={2} className="py-2 px-2 text-right text-sm">Totales:</td>
                        <td className="py-2 px-2 text-right text-sm">${totalDebe.toFixed(2)}</td>
                        <td className="py-2 px-2 text-right text-sm">${totalHaber.toFixed(2)}</td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {balanceError && (
                  <div className="flex items-center gap-2 mt-2 text-sm text-red-600 bg-red-50 rounded-lg p-3">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                    {balanceError}
                  </div>
                )}

                <div className="flex items-center gap-2 mt-2 text-sm">
                  <span className={Math.abs(totalDebe - totalHaber) < 0.001 && (totalDebe > 0 || totalHaber > 0) ? 'text-green-600' : 'text-gray-400'}>
                    {Math.abs(totalDebe - totalHaber) < 0.001 && (totalDebe > 0 || totalHaber > 0)
                      ? 'Póliza balanceada'
                      : `Diferencia: $${Math.abs(totalDebe - totalHaber).toFixed(2)}`}
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t">
                <button type="button" onClick={resetForm} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={createMutation.isPending}>
                  {createMutation.isPending ? 'Creando...' : 'Crear Póliza'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
