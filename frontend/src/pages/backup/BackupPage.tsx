import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { backupApi } from '@/services/api';
import { Database, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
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

  const restoreMutation = useMutation({
    mutationFn: (filename: string) => backupApi.restore(filename),
    onSuccess: () => toast.success('Restauración completada. Revisa que el sistema siga funcionando correctamente.'),
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error al restaurar backup'),
  });

  const deleteMutation = useMutation({
    mutationFn: (filename: string) => backupApi.remove(filename),
    onSuccess: () => {
      toast.success('Backup eliminado');
      queryClient.invalidateQueries({ queryKey: ['backups'] });
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error al eliminar backup'),
  });

  const handleRestore = (filename: string) => {
    if (!confirm(`¿Restaurar la base de datos desde "${filename}"?\n\nEsto SOBRESCRIBE los datos actuales con los del backup. Esta acción no se puede deshacer.`)) return;
    restoreMutation.mutate(filename);
  };

  const handleDelete = (filename: string) => {
    if (!confirm(`¿Eliminar el archivo de backup "${filename}"? Esto no afecta la base de datos actual.`)) return;
    deleteMutation.mutate(filename);
  };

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

      <p className="text-sm text-gray-500 dark:text-gray-400">
        Los backups automáticos diarios se activan con <code className="font-mono">BACKUP_AUTO=true</code> en el <code className="font-mono">.env</code> del backend
        (retención configurable con <code className="font-mono">BACKUP_RETENTION_DAYS</code>, 14 días por defecto).
      </p>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Archivo</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Tamaño</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={4} className="text-center py-8 text-gray-400">Cargando...</td></tr> :
             backups?.length === 0 ? <tr><td colSpan={4} className="text-center py-8 text-gray-400">Sin backups disponibles</td></tr> :
             backups?.map((b: any) => (
              <tr key={b.filename} className="hover:bg-gray-50 text-sm">
                <td className="px-4 py-3 font-mono">{b.filename}</td>
                <td className="px-4 py-3 text-right">{formatSize(b.size)}</td>
                <td className="px-4 py-3 text-right text-gray-500">{new Date(b.createdAt).toLocaleString()}</td>
                <td className="px-4 py-3 text-right">
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => handleRestore(b.filename)}
                      disabled={restoreMutation.isPending}
                      className="text-amber-600 hover:text-amber-800 disabled:opacity-50"
                      title="Restaurar este backup"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(b.filename)}
                      disabled={deleteMutation.isPending}
                      className="text-red-600 hover:text-red-800 disabled:opacity-50"
                      title="Eliminar archivo"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
