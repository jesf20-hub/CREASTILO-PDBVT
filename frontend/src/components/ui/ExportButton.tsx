import { api } from '@/services/api';
import { Download } from 'lucide-react';
import toast from 'react-hot-toast';

interface ExportButtonProps {
  endpoint: string;
  filename: string;
  filters?: Record<string, any>;
}

export default function ExportButton({ endpoint, filename, filters = {} }: ExportButtonProps) {
  const handleExport = async () => {
    try {
      const params = new URLSearchParams({ format: 'xls', ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined && v !== '')) }).toString();
      const response = await api.get(`/reports/export/${endpoint}?${params}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${filename}.xls`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Exportado');
    } catch {
      toast.error('Error al exportar');
    }
  };

  return (
    <button onClick={handleExport} className="btn-secondary text-xs flex items-center gap-1">
      <Download className="w-3 h-3" /> Exportar
    </button>
  );
}
