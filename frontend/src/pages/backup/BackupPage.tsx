import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { backupApi } from '@/services/api';
import { Database, Download, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';

export default function BackupPage() {
  const queryClient = useQueryClient();

  const { data: backups, isLoading } = useQuery({
    queryKey: ['backups'],
    queryFn: () => backupApi.list().then((r) => r.data),
  });

  const createMutation = useMutation({
    mutationFn: () => backupApi.create(),
    onSuccess: (r: any) => {
      toast.success(`Backup creado: ${r.data?.filename || ''}`);
      queryClient.invalidateQueries({ queryKey: ['backups'] });
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error al crear backup'),
  });

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2"><Database className="w-6 h-6" /> Backup de Base de Datos</h1>
        <button onClick={() => createMutation.mutate()} className="btn-primary flex items-center gap-2" disabled={createMutation.isPending}>
          <RefreshCw className={`w-4 h-4 ${createMutation.isPending ? 'animate-spin' : ''}`} />
          {createMutation.isPending ? 'Creando...' : 'Crear Backup'}
        </button>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Archivo</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Tamaño</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={3} className="text-center py-8 text-gray-400">Cargando...</td></tr> :
             backups?.length === 0 ? <tr><td colSpan={3} className="text-center py-8 text-gray-400">Sin backups disponibles</td></tr> :
             backups?.map((b: any) => (
              <tr key={b.filename} className="hover:bg-gray-50 text-sm">
                <td className="px-4 py-3 font-mono">{b.filename}</td>
                <td className="px-4 py-3 text-right">{formatSize(b.size)}</td>
                <td className="px-4 py-3 text-right text-gray-500">{new Date(b.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
