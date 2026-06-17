import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clientsApi } from '@/services/api';
import { Search, Users, Upload } from 'lucide-react';
import ExportButton from '@/components/ui/ExportButton';
import toast from 'react-hot-toast';

export default function ClientsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ['clients', search, page],
    queryFn: () => clientsApi.list({ search, page, limit: 20 }).then((r) => r.data),
  });

  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    try {
      const { data: r } = await clientsApi.importCsv(formData as any);
      toast.success(`${r.created} clientes importados`);
      if (r.errors?.length) r.errors.forEach((err: string) => toast.error(err));
      queryClient.invalidateQueries({ queryKey: ['clients'] });
    } catch {
      toast.error('Error al importar CSV');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Clientes</h1>
        <div className="flex gap-2">
          <input type="file" accept=".csv" id="csvClientsInput" className="hidden" onChange={handleCsvImport} />
          <button onClick={() => document.getElementById('csvClientsInput')?.click()} className="btn-secondary flex items-center gap-2 text-sm"><Upload className="w-4 h-4" /> Importar CSV</button>
          <ExportButton endpoint="clients" filename="clientes" />
        </div>
      </div>
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input type="text" placeholder="Buscar cliente..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="input-field pl-10" />
      </div>
      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Código</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">RFC</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Razón Social</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Contacto</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Límite Crédito</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Saldo Actual</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={7} className="text-center py-8 text-gray-400">Cargando...</td></tr> :
             data?.data?.length === 0 ? <tr><td colSpan={7} className="text-center py-8 text-gray-400"><Users className="w-12 h-12 mx-auto mb-2 opacity-30" />Sin clientes</td></tr> :
             data?.data?.map((c: any) => (
              <tr key={c.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm font-mono">{c.codigo}</td>
                <td className="px-4 py-3 text-sm font-mono text-gray-500">{c.rfc || '-'}</td>
                <td className="px-4 py-3 text-sm font-medium"><Link to={`/clients/${c.id}`} className="text-primary-600 hover:underline">{c.razonSocial || c.nombreComercial}</Link></td>
                <td className="px-4 py-3 text-sm text-gray-500">{c.contactoNombre || '-'}</td>
                <td className="px-4 py-3 text-sm text-right">${Number(c.limiteCredito).toLocaleString()}</td>
                <td className={`px-4 py-3 text-sm text-right font-medium ${Number(c.saldoActual) > 0 ? 'text-yellow-600' : ''}`}>${Number(c.saldoActual).toLocaleString()}</td>
                <td className="px-4 py-3 text-center"><span className={c.estatus === 'ACTIVO' ? 'badge-success' : 'badge-gray'}>{c.estatus}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && <div className="flex justify-between text-sm text-gray-500"><span>Pág {data.page} de {data.totalPages}</span><div className="flex gap-2">
        <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary text-sm">Anterior</button>
        <button onClick={() => setPage((p) => p + 1)} disabled={page >= data.totalPages} className="btn-secondary text-sm">Siguiente</button>
      </div></div>}
    </div>
  );
}
