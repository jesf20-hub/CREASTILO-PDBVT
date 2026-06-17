import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { cfdiApi, salesApi } from '@/services/api';
import { ChevronDown, FileText, Download, XCircle, Settings, Zap, Wifi, WifiOff } from 'lucide-react';
import toast from 'react-hot-toast';

export default function CfdiPage() {
  const [page, setPage] = useState(1);
  const [showConfig, setShowConfig] = useState(false);
  const [configForm, setConfigForm] = useState({
    rfcEmisor: '', razonSocialEmisor: '', regimenFiscal: '', codigoPostal: '',
    serieFactura: '', pacNombre: 'FACTURAPI', pacUrl: '', ambiente: 'PRUEBAS',
  });
  const [ventaTimbrar, setVentaTimbrar] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['cfdi-invoices', page],
    queryFn: () => cfdiApi.invoices({ page, limit: 20 }).then(r => r.data),
  });

  const { data: configData } = useQuery({
    queryKey: ['cfdi-config'],
    queryFn: () => cfdiApi.config().then(r => r.data),
  });

  const { data: pacStatus, refetch: refetchPac } = useQuery({
    queryKey: ['cfdi-pac'],
    queryFn: () => cfdiApi.testPac().then(r => r.data),
    enabled: false,
  });

  const queryClient = useQueryClient();

  useEffect(() => {
    if (configData) {
      setConfigForm({
        rfcEmisor: configData.rfcEmisor || '',
        razonSocialEmisor: configData.razonSocialEmisor || '',
        regimenFiscal: configData.regimenFiscal || '',
        codigoPostal: configData.codigoPostal || '',
        serieFactura: configData.serieFactura || '',
        pacNombre: configData.pacNombre || 'FACTURAPI',
        pacUrl: configData.pacUrl || '',
        ambiente: configData.ambiente || 'PRUEBAS',
      });
    }
  }, [configData]);

  const configMutation = useMutation({
    mutationFn: (data: any) => cfdiApi.updateConfig(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cfdi-config'] });
      toast.success('Configuración guardada');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al guardar'),
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, motivo }: { id: number; motivo: string }) => cfdiApi.cancel(id, motivo),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cfdi-invoices'] });
      toast.success('CFDI cancelado');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al cancelar'),
  });

  const handleConfigSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    configMutation.mutate(configForm);
  };

  const handleTestPac = () => {
    refetchPac();
    toast.success(pacStatus?.active ? 'Facturapi: Conectado' : 'Facturapi: No configurado');
  };

  const handleDownloadXml = (f: any) => {
    if (!f.xmlTimbrado) return toast.error('No hay XML disponible');
    const blob = new Blob([f.xmlTimbrado], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${f.serie}${f.folio}-${f.uuid}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const { data: ventasSinCfdi } = useQuery({
    queryKey: ['ventas-sin-cfdi'],
    queryFn: () => salesApi.list({ estatus: 'COMPLETADA', limit: 200, sinCfdi: true }).then(r => r.data),
  });

  const stampMutation = useMutation({
    mutationFn: (ventaId: number) => cfdiApi.stamp(ventaId),
    onSuccess: () => {
      toast.success('Factura timbrada');
      queryClient.invalidateQueries({ queryKey: ['cfdi-invoices'] });
      queryClient.invalidateQueries({ queryKey: ['ventas-sin-cfdi'] });
      setVentaTimbrar('');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al timbrar'),
  });

  const handleCancel = (f: any) => {
    if (!confirm('¿Estás seguro de cancelar este CFDI? Esta acción no se puede deshacer.')) return;
    const motivo = prompt('Motivo de cancelación:');
    if (!motivo) return;
    cancelMutation.mutate({ id: f.id, motivo });
  };

  return (
    <div className="space-y-6">
      <h1 className="page-title">Facturación Electrónica CFDI 4.0</h1>

      <div className="card">
        <button
          onClick={() => setShowConfig(!showConfig)}
          className="w-full flex items-center justify-between text-left"
        >
          <h3 className="font-semibold flex items-center gap-2"><Settings className="w-5 h-5" /> Configuración CFDI</h3>
          <ChevronDown className={`w-5 h-5 transition-transform ${showConfig ? 'rotate-180' : ''}`} />
        </button>
        {showConfig && (
          <form onSubmit={handleConfigSubmit} className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">RFC Emisor</label>
              <input type="text" className="input-field" value={configForm.rfcEmisor} onChange={(e) => setConfigForm({ ...configForm, rfcEmisor: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Razón Social</label>
              <input type="text" className="input-field" value={configForm.razonSocialEmisor} onChange={(e) => setConfigForm({ ...configForm, razonSocialEmisor: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Régimen Fiscal</label>
              <input type="text" className="input-field" value={configForm.regimenFiscal} onChange={(e) => setConfigForm({ ...configForm, regimenFiscal: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Código Postal</label>
              <input type="text" className="input-field" value={configForm.codigoPostal} onChange={(e) => setConfigForm({ ...configForm, codigoPostal: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Serie Factura</label>
              <input type="text" className="input-field" value={configForm.serieFactura} onChange={(e) => setConfigForm({ ...configForm, serieFactura: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Ambiente</label>
              <select className="input-field" value={configForm.ambiente} onChange={(e) => setConfigForm({ ...configForm, ambiente: e.target.value })}>
                <option value="PRUEBAS">Pruebas</option>
                <option value="PRODUCCION">Produccion</option>
              </select>
            </div>
            <div className="md:col-span-2 border-t pt-4 mt-2">
              <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
                <Settings className="w-4 h-4" /> Configurar PAC
              </h4>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">PAC Nombre</label>
              <select className="input-field" value={configForm.pacNombre} onChange={(e) => setConfigForm({ ...configForm, pacNombre: e.target.value })}>
                <option value="FACTURAPI">Facturapi</option>
                <option value="SWSCAP">SW Sapien</option>
                <option value="FINKOK">Finkok</option>
                <option value="">Ninguno (dummy)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">PAC URL / API Key</label>
              <input type="text" className="input-field" value={configForm.pacUrl} onChange={(e) => setConfigForm({ ...configForm, pacUrl: e.target.value })} placeholder="API Key de Facturapi" />
            </div>
            <div className="md:col-span-2 flex items-center gap-3">
              <button type="submit" className="btn-primary" disabled={configMutation.isPending}>Guardar Configuración</button>
              <button type="button" onClick={handleTestPac} className="btn-secondary flex items-center gap-2">
                {pacStatus?.active ? <Wifi className="w-4 h-4 text-green-500" /> : <WifiOff className="w-4 h-4 text-red-500" />}
                Probar PAC
              </button>
              {pacStatus && (
                <span className={`text-sm ${pacStatus.active ? 'text-green-600' : 'text-red-600'}`}>
                  Facturapi: {pacStatus.active ? 'Conectado' : 'No configurado'}
                </span>
              )}
            </div>
          </form>
        )}
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">UUID</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Folio</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Cliente</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Total</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">Fecha</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? <tr><td colSpan={7} className="text-center py-8 text-gray-400">Cargando...</td></tr> :
             data?.data?.map((f: any) => (
              <tr key={f.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm font-mono text-xs">{f.uuid.substring(0, 8)}...</td>
                <td className="px-4 py-3 text-sm font-mono">{f.serie}{f.folio}</td>
                <td className="px-4 py-3 text-sm">{f.venta?.cliente?.razonSocial || '-'}</td>
                <td className="px-4 py-3 text-sm text-right font-medium">${Number(f.venta?.total || 0).toFixed(2)}</td>
                <td className="px-4 py-3 text-center">
                  <span className={f.estatus === 'TIMBRADO' ? 'badge-success' : f.estatus === 'CANCELADO' ? 'badge-danger' : 'badge-warning'}>
                    {f.estatus}
                  </span>
                </td>
                <td className="px-4 py-3 text-sm text-right text-gray-500">{new Date(f.fechaTimbrado).toLocaleString()}</td>
                <td className="px-4 py-3 text-center">
                  <div className="flex justify-center gap-2">
                    <button onClick={() => handleDownloadXml(f)} className="text-primary-600 hover:text-primary-800" title="Descargar XML"><Download className="w-4 h-4" /></button>
                    {f.estatus === 'TIMBRADO' && (
                      <button onClick={() => handleCancel(f)} className="text-red-600 hover:text-red-800" title="Cancelar"><XCircle className="w-4 h-4" /></button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h3 className="font-semibold mb-3 flex items-center gap-2"><Zap className="w-5 h-5 text-primary-600" /> Timbrar Factura</h3>
        <div className="flex gap-3 items-end">
          <div className="flex-1">
            <label className="block text-sm font-medium text-gray-700 mb-1">Venta completada</label>
            <select value={ventaTimbrar} onChange={(e) => setVentaTimbrar(e.target.value)} className="input-field">
              <option value="">Seleccionar venta...</option>
              {(ventasSinCfdi?.data || []).map((v: any) => (
                <option key={v.id} value={v.id}>#{v.folio} - {v.cliente?.razonSocial || 'Público General'} - ${Number(v.total).toFixed(2)}</option>
              ))}
            </select>
          </div>
          <button
            onClick={() => ventaTimbrar && stampMutation.mutate(Number(ventaTimbrar))}
            disabled={!ventaTimbrar || stampMutation.isPending}
            className="btn-primary"
          >
            {stampMutation.isPending ? 'Timbrando...' : 'Timbrar'}
          </button>
        </div>
      </div>
    </div>
  );
}
