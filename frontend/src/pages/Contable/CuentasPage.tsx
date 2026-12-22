import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { Plus, Edit2, Trash2, Search, X, ListTree, List } from 'lucide-react';
import toast from 'react-hot-toast';

interface CuentaForm {
  codigo: string;
  nombre: string;
  tipo: string;
  naturaleza: string;
  nivel: number;
  cuentaPadreId: number | '';
  esDetalle: boolean;
  codigoSat: string;
  saldoInicial: string;
}

const defaultForm: CuentaForm = {
  codigo: '', nombre: '', tipo: 'ACTIVO', naturaleza: 'DEUDORA',
  nivel: 1, cuentaPadreId: '', esDetalle: true, codigoSat: '', saldoInicial: '',
};

const tiposCuenta = ['ACTIVO', 'PASIVO', 'CAPITAL', 'INGRESO', 'COSTO', 'GASTO'];

export default function CuentasPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [tipoFilter, setTipoFilter] = useState('');
  const [treeView, setTreeView] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<CuentaForm>(defaultForm);

  const { data, isLoading } = useQuery({
    queryKey: ['contable-cuentas', search, tipoFilter],
    queryFn: () => api.get('/contable/cuentas', { params: { search: search || undefined, tipo: tipoFilter || undefined, limit: 500 } }).then((r) => r.data),
  });

  const { data: treeData, isLoading: treeLoading } = useQuery({
    queryKey: ['contable-cuentas-tree'],
    queryFn: () => api.get('/contable/cuentas/tree').then((r) => r.data),
    enabled: treeView,
  });

  const createMutation = useMutation({
    mutationFn: (d: any) => api.post('/contable/cuentas', d),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contable-cuentas'] });
      queryClient.invalidateQueries({ queryKey: ['contable-cuentas-tree'] });
      toast.success('Cuenta creada');
      closeModal();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data: d }: { id: number; data: any }) => api.put(`/contable/cuentas/${id}`, d),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contable-cuentas'] });
      queryClient.invalidateQueries({ queryKey: ['contable-cuentas-tree'] });
      toast.success('Cuenta actualizada');
      closeModal();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al actualizar'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.delete(`/contable/cuentas/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contable-cuentas'] });
      queryClient.invalidateQueries({ queryKey: ['contable-cuentas-tree'] });
      toast.success('Cuenta eliminada');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al eliminar'),
  });

  const openCreate = (padreId?: number) => {
    setEditing(null);
    setForm({ ...defaultForm, cuentaPadreId: padreId ?? '' });
    setShowModal(true);
  };

  const openEdit = (cuenta: any) => {
    setEditing(cuenta);
    setForm({
      codigo: cuenta.codigo || '',
      nombre: cuenta.nombre || '',
      tipo: cuenta.tipo || 'ACTIVO',
      naturaleza: cuenta.naturaleza || 'DEUDORA',
      nivel: cuenta.nivel || 1,
      cuentaPadreId: cuenta.cuentaPadreId ?? '',
      esDetalle: !!cuenta.esDetalle,
      codigoSat: cuenta.codigoSat || '',
      saldoInicial: cuenta.saldoInicial != null ? String(Number(cuenta.saldoInicial)) : '',
    });
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditing(null);
    setForm(defaultForm);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const saldoInicial = form.saldoInicial === '' ? undefined : Number(form.saldoInicial);
    if (editing) {
      // El código, el tipo, la naturaleza y la cuenta padre no cambian: ya hay pólizas con ellos.
      updateMutation.mutate({ id: editing.id, data: { nombre: form.nombre, codigoSat: form.codigoSat, saldoInicial } });
    } else {
      createMutation.mutate({
        codigo: form.codigo, nombre: form.nombre, tipo: form.tipo, naturaleza: form.naturaleza, nivel: form.nivel,
        cuentaPadreId: form.cuentaPadreId || undefined, esDetalle: form.esDetalle, codigoSat: form.codigoSat || undefined, saldoInicial,
      });
    }
  };

  const handleDelete = (id: number) => {
    if (!confirm('¿Eliminar esta cuenta? Si ya tiene movimientos sólo se da de baja.')) return;
    deleteMutation.mutate(id);
  };

  const renderTree = (nodes: any[], depth: number = 0) => {
    return nodes.map((node: any) => (
      <div key={node.id}>
        <div className={`flex items-center gap-2 px-4 py-2 hover:bg-gray-50 border-b ${depth > 0 ? 'bg-gray-50/50' : ''}`}
          style={{ paddingLeft: `${16 + depth * 24}px` }}>
          <span className="text-sm font-mono w-20 flex-shrink-0">{node.codigo}</span>
          <span className="text-sm flex-1 font-medium">{node.nombre}</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100">{node.tipo}</span>
          <span className="text-xs text-gray-500 w-16 text-center">{node.naturaleza?.charAt(0)}</span>
          <span className="text-xs text-gray-400 w-10 text-center">N{node.nivel}</span>
          <div className="flex gap-1">
            <button onClick={() => openEdit(node)} className="text-gray-400 hover:text-primary-600" title="Editar">
              <Edit2 className="w-3.5 h-3.5" />
            </button>
            <button onClick={() => handleDelete(node.id)} className="text-gray-400 hover:text-red-600" title="Eliminar">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        {node.children && node.children.length > 0 && renderTree(node.children, depth + 1)}
      </div>
    ));
  };

  const cuentas = data?.data || data || [];
  const treeNodes = treeData?.data || treeData || [];

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Catálogo de Cuentas</h1>
        <div className="flex gap-2">
          <button
            onClick={() => setTreeView(!treeView)}
            className={`btn-secondary flex items-center gap-2 text-sm ${treeView ? 'bg-primary-50 border-primary-300' : ''}`}
          >
            {treeView ? <List className="w-4 h-4" /> : <ListTree className="w-4 h-4" />}
            {treeView ? 'Lista' : 'Árbol'}
          </button>
          <button onClick={() => openCreate()} className="btn-primary flex items-center gap-2">
            <Plus className="w-4 h-4" /> Nueva Cuenta
          </button>
        </div>
      </div>

      <div className="flex gap-4 flex-wrap">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar por código o nombre..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-field pl-10"
          />
        </div>
        <select
          value={tipoFilter}
          onChange={(e) => setTipoFilter(e.target.value)}
          className="input-field w-40"
        >
          <option value="">Todos los tipos</option>
          {tiposCuenta.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      <div className="card p-0 overflow-hidden">
        {treeView ? (
          <div>
            {treeLoading ? (
              <div className="text-center py-8 text-gray-400">Cargando...</div>
            ) : treeNodes.length === 0 ? (
              <div className="text-center py-8 text-gray-400">Sin cuentas registradas</div>
            ) : (
              <div className="divide-y">{renderTree(treeNodes)}</div>
            )}
          </div>
        ) : (
          <table className="w-full">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Código</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Nombre</th>
                <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Tipo</th>
                <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Naturaleza</th>
                <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Nivel</th>
                <th className="text-center px-4 py-3 text-sm font-medium text-gray-500" title="Código agrupador del SAT para la contabilidad electrónica">Código SAT</th>
                <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400">Cargando...</td></tr>
              ) : cuentas.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-8 text-gray-400">Sin cuentas registradas</td></tr>
              ) : (
                cuentas.map((c: any) => (
                  <tr key={c.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm font-mono">{c.codigo}</td>
                    <td className="px-4 py-3 text-sm font-medium">{c.nombre}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={`badge text-xs ${c.tipo === 'ACTIVO' || c.tipo === 'COSTO' || c.tipo === 'GASTO' ? 'badge-info' : c.tipo === 'PASIVO' || c.tipo === 'CAPITAL' ? 'badge-warning' : 'badge-success'}`}>
                        {c.tipo}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center text-sm">{c.naturaleza}</td>
                    <td className="px-4 py-3 text-center text-sm text-gray-500">{c.nivel}{c.esDetalle ? '' : ' · grupo'}</td>
                    <td className="px-4 py-3 text-center text-sm font-mono">{c.codigoSat || <span className="text-red-500 font-sans" title="Falta para el XML del SAT">falta</span>}</td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex justify-center gap-1">
                        <button onClick={() => openEdit(c)} className="text-primary-600 hover:text-primary-800" title="Editar">
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleDelete(c.id)} className="text-red-500 hover:text-red-700" title="Eliminar">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 overflow-y-auto py-8">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6 mx-4">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">{editing ? 'Editar Cuenta' : 'Nueva Cuenta'}</h2>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Código *</label>
                  <input type="text" className="input-field" required disabled={!!editing} value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nivel</label>
                  <input type="number" min={1} max={6} className="input-field" disabled={!!editing} value={form.nivel} onChange={(e) => setForm({ ...form, nivel: parseInt(e.target.value) || 1 })} />
                </div>
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label>
                  <input type="text" className="input-field" required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tipo *</label>
                  <select className="input-field" disabled={!!editing} value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
                    {tiposCuenta.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Naturaleza</label>
                  <select className="input-field" disabled={!!editing} value={form.naturaleza} onChange={(e) => setForm({ ...form, naturaleza: e.target.value })}>
                    <option value="DEUDORA">Deudora</option>
                    <option value="ACREEDORA">Acreedora</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Cuenta Padre</label>
                  <select className="input-field" disabled={!!editing} value={form.cuentaPadreId} onChange={(e) => setForm({ ...form, cuentaPadreId: e.target.value ? Number(e.target.value) : '' })}>
                    <option value="">Sin cuenta padre (raíz)</option>
                    {cuentas.filter((c: any) => !c.esDetalle).map((c: any) => (
                      <option key={c.id} value={c.id}>{c.codigo} - {c.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="cta-sat" className="block text-sm font-medium text-gray-700 mb-1">Código SAT</label>
                  <input id="cta-sat" type="text" className="input-field font-mono" placeholder="101.01" value={form.codigoSat} onChange={(e) => setForm({ ...form, codigoSat: e.target.value.trim() })} />
                </div>
                <div>
                  <label htmlFor="cta-saldo" className="block text-sm font-medium text-gray-700 mb-1">Saldo de apertura</label>
                  <input id="cta-saldo" type="number" step="0.01" className="input-field" value={form.saldoInicial} onChange={(e) => setForm({ ...form, saldoInicial: e.target.value })} />
                </div>
                <label className="col-span-2 flex items-center gap-2 text-sm">
                  <input type="checkbox" disabled={!!editing} checked={form.esDetalle} onChange={(e) => setForm({ ...form, esDetalle: e.target.checked })} />
                  Lleva movimientos (subcuenta). Sin marcar es una cuenta de grupo que sólo suma a sus subcuentas.
                </label>
                <p className="col-span-2 text-xs text-gray-500">El código SAT es el código agrupador del Anexo 24; revísalo con tu contador.</p>
              </div>
              <div className="flex justify-end gap-3 pt-2 border-t">
                <button type="button" onClick={closeModal} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={createMutation.isPending || updateMutation.isPending}>
                  {createMutation.isPending || updateMutation.isPending ? 'Guardando...' : editing ? 'Guardar Cambios' : 'Crear Cuenta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
