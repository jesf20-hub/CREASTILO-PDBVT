import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { Upload, FileText, Scan, FileCheck, X } from 'lucide-react';
import toast from 'react-hot-toast';

const ocrApi = {
  upload: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/ocr/invoice', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  invoices: () => api.get('/ocr/invoices'),
};

export default function OcrPage() {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const { data: invoices, isLoading } = useQuery({
    queryKey: ['ocr-invoices'],
    queryFn: () => ocrApi.invoices().then((r: any) => r.data).catch(() => []),
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => ocrApi.upload(file),
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ['ocr-invoices'] });
      toast.success('Factura procesada correctamente');
      if (res?.data) {
        toast((t) => (
          <div className="text-sm">
            <p className="font-semibold">Datos extraidos:</p>
            <p>RFC: {res.data.rfc || '-'} | Folio: {res.data.folio || '-'}</p>
            <p>UUID: {res.data.uuid || '-'} | Total: ${res.data.total || '-'}</p>
          </div>
        ), { duration: 6000 });
      }
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al procesar factura'),
  });

  const handleFile = (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!['pdf', 'xml'].includes(ext || '')) {
      toast.error('Solo se aceptan archivos PDF y XML');
      return;
    }
    uploadMutation.mutate(file);
  };

  const invoiceList = Array.isArray(invoices) ? invoices : [];

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2">
          <Scan className="w-6 h-6" /> OCR Facturas
        </h1>
      </div>

      <div
        className={`card border-dashed border-2 text-center py-12 cursor-pointer transition-colors ${
          dragOver ? 'border-primary-500 bg-primary-50' : 'border-gray-300 hover:border-primary-400'
        } ${uploadMutation.isPending ? 'opacity-50 pointer-events-none' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]); }}
        onClick={() => fileRef.current?.click()}
      >
        <Upload className="w-12 h-12 text-gray-400 mx-auto mb-4" />
        <p className="text-lg font-medium text-gray-700 mb-1">
          {uploadMutation.isPending ? 'Procesando...' : 'Arrastra una factura XML o PDF'}
        </p>
        <p className="text-sm text-gray-500">o haz clic para seleccionar archivo</p>
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.xml"
          className="hidden"
          onChange={(e) => { if (e.target.files?.[0]) handleFile(e.target.files[0]); }}
        />
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="px-6 py-4 border-b">
          <h3 className="font-semibold flex items-center gap-2">
            <FileCheck className="w-4 h-4" /> Facturas Procesadas
          </h3>
        </div>
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">RFC Emisor</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Folio</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">UUID</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Total</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={5} className="text-center py-8 text-gray-400">Cargando...</td></tr>
            ) : invoiceList.length > 0 ? (
              invoiceList.map((inv: any, i: number) => (
                <tr key={inv.id || i} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-mono text-primary-600">{inv.rfcEmisor || inv.rfc || '-'}</td>
                  <td className="px-4 py-3 text-sm font-medium">{inv.folio || '-'}</td>
                  <td className="px-4 py-3 text-sm font-mono text-gray-500 max-w-[180px] truncate" title={inv.uuid}>
                    {inv.uuid || inv.UUID || '-'}
                  </td>
                  <td className="px-4 py-3 text-sm text-right font-mono">
                    {inv.total != null ? `$${Number(inv.total).toLocaleString('es-MX', { minimumFractionDigits: 2 })}` : '-'}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-500">
                    {inv.createdAt ? new Date(inv.createdAt).toLocaleDateString() : '-'}
                  </td>
                </tr>
              ))
            ) : (
              <tr><td colSpan={5} className="text-center py-8 text-gray-400">No hay facturas procesadas</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
