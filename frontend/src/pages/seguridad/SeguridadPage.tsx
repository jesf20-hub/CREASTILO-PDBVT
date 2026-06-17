import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { Shield, Key, QrCode, History, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';

export default function SeguridadPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'2fa' | 'log'>('2fa');
  const [token, setToken] = useState('');

  const { data: accessLog } = useQuery({
    queryKey: ['access-log'],
    queryFn: () => api.get('/seguridad/access-log?limit=50').then((r: any) => r.data),
    enabled: tab === 'log',
  });

  const enableMutation = useMutation({
    mutationFn: () => api.post('/seguridad/2fa/enable'),
    onSuccess: (res: any) => toast.success('2FA activado. Escanea el QR: ' + res.data.qrUrl?.substring(0, 50) + '...'),
  });

  const verifyMutation = useMutation({
    mutationFn: (t: string) => api.post(`/seguridad/2fa/verify?token=${t}`),
    onSuccess: () => toast.success('Token 2FA verificado!'),
    onError: (e: any) => toast.error(e.response?.data?.message || 'Token invalido'),
  });

  const disableMutation = useMutation({
    mutationFn: () => api.post('/seguridad/2fa/disable'),
    onSuccess: () => { toast.success('2FA desactivado'); queryClient.invalidateQueries(); },
  });

  return (
    <div className="space-y-6">
      <h1 className="page-title flex items-center gap-2"><Shield className="w-6 h-6" /> Seguridad</h1>

      <div className="flex gap-2">
        <button onClick={() => setTab('2fa')} className={`btn-${tab === '2fa' ? 'primary' : 'secondary'} text-sm flex items-center gap-1`}><Key className="w-4 h-4" /> 2FA</button>
        <button onClick={() => setTab('log')} className={`btn-${tab === 'log' ? 'primary' : 'secondary'} text-sm flex items-center gap-1`}><History className="w-4 h-4" /> Accesos</button>
      </div>

      {tab === '2fa' ? (
        <div className="card space-y-4 max-w-md">
          <h3 className="font-semibold">Autenticacion de Dos Factores (2FA)</h3>
          <p className="text-sm text-gray-500">Protege tu cuenta con un codigo de 6 digitos desde Google Authenticator.</p>
          <div className="flex gap-2">
            <button onClick={() => enableMutation.mutate()} className="btn-primary flex items-center gap-2"><QrCode className="w-4 h-4" /> Activar 2FA</button>
            <button onClick={() => disableMutation.mutate()} className="btn-secondary text-red-600">Desactivar</button>
          </div>
          <div className="flex gap-2 pt-2 border-t">
            <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="Codigo de 6 digitos" maxLength={6} className="input-field flex-1 text-center font-mono text-lg tracking-widest" />
            <button onClick={() => verifyMutation.mutate(token)} className="btn-primary">Verificar</button>
          </div>
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Usuario</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Accion</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">IP</th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Dispositivo</th>
                <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {accessLog?.data?.length === 0 && <tr><td colSpan={5} className="text-center py-8 text-gray-400">Sin registros</td></tr>}
              {accessLog?.data?.map((l: any) => (
                <tr key={l.id} className="hover:bg-gray-50 text-sm">
                  <td className="px-4 py-2">{l.usuario?.nombre} {l.usuario?.username}</td>
                  <td className="px-4 py-2"><span className="badge-success text-xs">{l.accion}</span></td>
                  <td className="px-4 py-2 font-mono text-xs">{l.ipAddress || '-'}</td>
                  <td className="px-4 py-2 text-xs text-gray-500 max-w-[200px] truncate">{l.userAgent || '-'}</td>
                  <td className="px-4 py-2 text-right text-xs text-gray-500">{new Date(l.createdAt).toLocaleString('es-MX')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
