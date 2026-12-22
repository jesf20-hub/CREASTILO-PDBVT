import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { Mail, Send, Settings, FileText, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';

const emailApi = {
  history: () => api.get('/notifications/email/history'),
  smtpConfig: () => api.get('/notifications/email/config'),
  updateSmtp: (data: any) => api.put('/notifications/email/config', data),
  testEmail: () => api.post('/notifications/email/test'),
  sendInvoice: (ventaId: number) => api.post(`/notifications/email/invoice/${ventaId}`),
  sendReminder: (cuentaId: number) => api.post(`/notifications/email/reminder/${cuentaId}`),
  sales: () => api.get('/sales'),
};

export default function EmailPage() {
  const queryClient = useQueryClient();
  const [smtpForm, setSmtpForm] = useState({ host: '', port: 587, user: '', password: '', from: '' });
  const [showSmtp, setShowSmtp] = useState(false);
  const [ventaId, setVentaId] = useState('');

  const { data: history, isLoading: histLoading } = useQuery({
    queryKey: ['email-history'],
    queryFn: () => emailApi.history().then((r: any) => r.data?.data || []).catch(() => []),
  });

  const { data: sales } = useQuery({
    queryKey: ['sales-list'],
    queryFn: () => emailApi.sales().then((r: any) => r.data).catch(() => []),
    enabled: true,
  });

  useQuery({
    queryKey: ['smtp-config'],
    queryFn: () => emailApi.smtpConfig().then((r: any) => {
      // La contraseña nunca vuelve del backend (getConfig() la omite a propósito)
      // — se conserva lo que haya en el formulario en vez de sobreescribir con undefined.
      if (r.data && r.data.origen !== 'NINGUNO') {
        setSmtpForm((prev) => ({ ...prev, host: r.data.host || '', port: r.data.port || 587, user: r.data.user || '', from: r.data.from || '' }));
      }
      return r.data;
    }).catch(() => null),
  });

  const smtpMutation = useMutation({
    // El backend espera `pass`, no `password` — se traduce aquí para no romper
    // el resto del formulario, que sigue usando `password` como nombre de campo.
    mutationFn: (data: typeof smtpForm) => emailApi.updateSmtp({ host: data.host, port: data.port, user: data.user, pass: data.password, from: data.from }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['smtp-config'] });
      toast.success('Config SMTP guardada');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al guardar'),
  });

  const testMutation = useMutation({
    mutationFn: () => emailApi.testEmail(),
    onSuccess: () => toast.success('Correo de prueba enviado'),
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al enviar'),
  });

  const invoiceMutation = useMutation({
    mutationFn: () => emailApi.sendInvoice(Number(ventaId)),
    onSuccess: () => { toast.success('Correo de factura enviado'); setVentaId(''); },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al enviar'),
  });

  const historyItems = Array.isArray(history) ? history : [];
  const salesList = Array.isArray(sales) ? sales : [];

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title flex items-center gap-2">
          <Mail className="w-6 h-6" /> Config Email
        </h1>
        <button
          onClick={() => { setShowSmtp(!showSmtp); if (!showSmtp) queryClient.invalidateQueries({ queryKey: ['smtp-config'] }); }}
          className="btn-primary flex items-center gap-2"
        >
          <Settings className="w-4 h-4" /> Config SMTP
        </button>
      </div>

      {showSmtp && (
        <div className="card">
          <h3 className="font-semibold mb-4">Servidor SMTP</h3>
          <form onSubmit={(e) => { e.preventDefault(); smtpMutation.mutate(smtpForm); }} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Host</label>
                <input type="text" className="input-field" value={smtpForm.host} onChange={(e) => setSmtpForm({ ...smtpForm, host: e.target.value })} placeholder="smtp.ejemplo.com" required />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Puerto</label>
                <input type="number" className="input-field" value={smtpForm.port} onChange={(e) => setSmtpForm({ ...smtpForm, port: Number(e.target.value) })} required />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Usuario</label>
                <input type="text" className="input-field" value={smtpForm.user} onChange={(e) => setSmtpForm({ ...smtpForm, user: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Contrasena</label>
                <input type="password" className="input-field" value={smtpForm.password} onChange={(e) => setSmtpForm({ ...smtpForm, password: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Remitente (From)</label>
                <input type="email" className="input-field" value={smtpForm.from} onChange={(e) => setSmtpForm({ ...smtpForm, from: e.target.value })} placeholder="noreply@empresa.com" required />
              </div>
            </div>
            <div className="flex gap-3">
              <button type="submit" className="btn-primary" disabled={smtpMutation.isPending}>Guardar</button>
              <button type="button" onClick={() => testMutation.mutate()} className="btn-secondary flex items-center gap-1" disabled={testMutation.isPending}>
                <Send className="w-4 h-4" /> Probar Email
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="card">
        <h3 className="font-semibold mb-4 flex items-center gap-2">
          <FileText className="w-4 h-4" /> Enviar Factura por Email
        </h3>
        <div className="flex items-end gap-3">
          <div className="flex-1">
            <label className="block text-sm font-medium text-gray-700 mb-1">ID de Venta</label>
            <input type="number" className="input-field" value={ventaId} onChange={(e) => setVentaId(e.target.value)} placeholder="Ej. 123" />
          </div>
          <button
            onClick={() => invoiceMutation.mutate()}
            disabled={!ventaId || invoiceMutation.isPending}
            className="btn-primary flex items-center gap-1"
          >
            <Send className="w-4 h-4" /> Enviar
          </button>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="px-6 py-4 border-b">
          <h3 className="font-semibold flex items-center gap-2">
            <Mail className="w-4 h-4" /> Historial de Notificaciones
          </h3>
        </div>
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Tipo</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Destinatario</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Asunto</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {histLoading ? (
              <tr><td colSpan={5} className="text-center py-8 text-gray-400">Cargando...</td></tr>
            ) : historyItems.length > 0 ? (
              historyItems.map((h: any, i: number) => (
                <tr key={h.id || i} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm text-gray-500">
                    {h.createdAt ? new Date(h.createdAt).toLocaleString() : '-'}
                  </td>
                  <td className="px-4 py-3 text-sm">{h.type || h.tipo || '-'}</td>
                  <td className="px-4 py-3 text-sm font-mono">{h.recipient || h.email || h.to || '-'}</td>
                  <td className="px-4 py-3 text-sm">{h.subject || h.asunto || '-'}</td>
                  <td className="px-4 py-3">
                    <span className={h.exitoso !== false ? 'badge-success' : 'badge-danger'}>
                      {h.exitoso === false ? 'ERROR' : (h.modo || h.status || h.estatus || 'OK')}
                    </span>
                  </td>
                </tr>
              ))
            ) : (
              <tr><td colSpan={5} className="text-center py-8 text-gray-400">No hay notificaciones registradas</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
