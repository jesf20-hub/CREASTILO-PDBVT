import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { providersApi } from '@/services/api';
import { Pencil, Plus, Search, Upload } from 'lucide-react';
import ExportButton from '@/components/ui/ExportButton';
import toast from 'react-hot-toast';
import { useAuthStore } from '@/stores/authStore';
import { hasPermiso } from '@/components/layout/Sidebar';
import ProveedorModal from './ProveedorModal';

export default function ProvidersPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  // null: cerrado; 'nuevo': alta; un proveedor: edición
  const [editando, setEditando] = useState<any | 'nuevo' | null>(null);
  const user = useAuthStore((s) => s.user);
  const puedeCrear = hasPermiso(user, 'providers.create');
  const puedeEditar = hasPermiso(user, 'providers.update');
  const { data, isLoading } = useQuery({
    queryKey: ['providers', search, page],
    queryFn: () => providersApi.list({ search, page, limit: 20 }).then((r) => r.data),
  });

  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    try {
      const { data: r } = await providersApi.importCsv(formData as any);
      toast.success(`${r.created} proveedores importados`);
      if (r.errors?.length) r.errors.forEach((err: string) => toast.error(err));
      queryClient.invalidateQueries({ queryKey: ['providers'] });
    } catch {
      toast.error('Error al importar CSV');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Proveedores</h1>
        <div className="flex gap-2">
          <input type="file" accept=".csv" id="csvProvidersInput" className="hidden" onChange={handleCsvImport} />
          <button onClick={() => document.getElementById('csvProvidersInput')?.click()} className="btn-secondary flex items-center gap-2 text-sm"><Upload className="w-4 h-4" /> Importar CSV</button>
          <ExportButton endpoint="providers" filename="proveedores" />
          {puedeCrear && <button onClick={() => setEditando('nuevo')} className="btn-primary flex items-center gap-2 text-sm"><Plus className="w-4 h-4" /> Nuevo proveedor</button>}
        </div>
      </div>
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input type="text" placeholder="Buscar proveedor..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="input-field pl-10" />
      </div>
      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Código</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">RFC</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Razón Social</th><th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Contacto</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Días Crédito</th><th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Límite</th><th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th>{puedeEditar && <th className="px-4 py-3"><span className="sr-only">Acciones</span></th>}</tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={puedeEditar ? 8 : 7} className="text-center py-8 text-gray-400">Cargando...</td></tr> :
             data?.data?.map((p: any) => (
              <tr key={p.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm font-mono">{p.codigo}</td>
                <td className="px-4 py-3 text-sm font-mono">{p.rfc}</td>
                <td className="px-4 py-3 text-sm font-medium">{p.razonSocial}</td>
                <td className="px-4 py-3 text-sm text-gray-500">{p.contactoNombre || '-'}</td>
                <td className="px-4 py-3 text-sm text-right">{p.diasCredito}</td>
                <td className="px-4 py-3 text-sm text-right">${Number(p.limiteCredito).toLocaleString()}</td>
                <td className="px-4 py-3 text-center"><span className={p.estatus === 'ACTIVO' ? 'badge-success' : 'badge-gray'}>{p.estatus}</span></td>
                {puedeEditar && <td className="px-4 py-3 text-right"><button onClick={() => setEditando(p)} aria-label={`Editar ${p.razonSocial}`} title="Editar" className="p-1 text-gray-500 hover:text-primary-600"><Pencil className="w-4 h-4" /></button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editando && <ProveedorModal proveedor={editando === 'nuevo' ? null : editando} onClose={() => setEditando(null)} />}
    </div>
  );
}
