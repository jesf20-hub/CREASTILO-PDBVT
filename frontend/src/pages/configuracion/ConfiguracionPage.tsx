import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { configuracionApi } from '@/services/api';
import { Save, Building2 } from 'lucide-react';
import toast from 'react-hot-toast';

export default function ConfiguracionPage() {
  const [form, setForm] = useState({
    empresaNombre: '', empresaRfc: '', empresaDireccion: '', empresaTelefono: '', empresaEmail: '',
    ivaPorcentaje: 16, moneda: 'MXN', margenMinimo: 0, limiteEfectivoCaja: '' as number | '',
  });
  const queryClient = useQueryClient();

  const { data: config } = useQuery({
    queryKey: ['configuracion-general'],
    queryFn: () => configuracionApi.get().then((r) => r.data),
  });

  useEffect(() => {
    if (config) setForm({ empresaNombre: config.empresaNombre || '', empresaRfc: config.empresaRfc || '', empresaDireccion: config.empresaDireccion || '', empresaTelefono: config.empresaTelefono || '', empresaEmail: config.empresaEmail || '', ivaPorcentaje: Number(config.ivaPorcentaje) || 16, moneda: config.moneda || 'MXN', margenMinimo: Number(config.margenMinimo ?? 0), limiteEfectivoCaja: config.limiteEfectivoCaja != null ? Number(config.limiteEfectivoCaja) : '' });
  }, [config]);

  const mutation = useMutation({
    mutationFn: (d: any) => configuracionApi.update(d),
    onSuccess: () => { toast.success('Configuración guardada'); queryClient.invalidateQueries({ queryKey: ['configuracion-general'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    mutation.mutate({ ...form, limiteEfectivoCaja: form.limiteEfectivoCaja === '' ? null : form.limiteEfectivoCaja });
  };

  return (
    <div className="space-y-6">
      <h1 className="page-title flex items-center gap-2"><Building2 className="w-6 h-6" /> Configuración General</h1>
      <form onSubmit={handleSubmit} className="card max-w-2xl space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div><label className="block text-sm font-medium text-gray-700 mb-1">Nombre de la Empresa</label><input type="text" value={form.empresaNombre} onChange={(e) => setForm({ ...form, empresaNombre: e.target.value })} className="input-field" /></div>
          <div><label className="block text-sm font-medium text-gray-700 mb-1">RFC</label><input type="text" value={form.empresaRfc} onChange={(e) => setForm({ ...form, empresaRfc: e.target.value })} className="input-field" /></div>
          <div className="md:col-span-2"><label className="block text-sm font-medium text-gray-700 mb-1">Dirección</label><textarea value={form.empresaDireccion} onChange={(e) => setForm({ ...form, empresaDireccion: e.target.value })} className="input-field" rows={2} /></div>
          <div><label className="block text-sm font-medium text-gray-700 mb-1">Teléfono</label><input type="text" value={form.empresaTelefono} onChange={(e) => setForm({ ...form, empresaTelefono: e.target.value })} className="input-field" /></div>
          <div><label className="block text-sm font-medium text-gray-700 mb-1">Email</label><input type="email" value={form.empresaEmail} onChange={(e) => setForm({ ...form, empresaEmail: e.target.value })} className="input-field" /></div>
          <div><label className="block text-sm font-medium text-gray-700 mb-1">IVA %</label><input type="number" step="0.01" value={form.ivaPorcentaje} onChange={(e) => setForm({ ...form, ivaPorcentaje: parseFloat(e.target.value) || 0 })} className="input-field" /></div>
          <div><label className="block text-sm font-medium text-gray-700 mb-1">Moneda</label><select value={form.moneda} onChange={(e) => setForm({ ...form, moneda: e.target.value })} className="input-field"><option value="MXN">MXN - Peso Mexicano</option><option value="USD">USD - Dólar</option></select></div>
          <div className="md:col-span-2 border-t pt-4"><h2 className="font-semibold text-gray-800">Caja</h2></div>
          <div><label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="cfg-margen">Margen mínimo general (%)</label><input id="cfg-margen" type="number" step="0.01" min="0" max="99" value={form.margenMinimo} onChange={(e) => setForm({ ...form, margenMinimo: parseFloat(e.target.value) || 0 })} className="input-field" /><p className="text-xs text-gray-500 mt-1">Vender abajo de este margen pide PIN de supervisor. Con 0 solo se protege contra vender abajo del costo. Cada producto puede tener el suyo.</p></div>
          <div><label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="cfg-limite">Límite de efectivo en caja ($)</label><input id="cfg-limite" type="number" step="0.01" min="0" placeholder="Sin límite" value={form.limiteEfectivoCaja} onChange={(e) => setForm({ ...form, limiteEfectivoCaja: e.target.value === '' ? '' : parseFloat(e.target.value) })} className="input-field" /><p className="text-xs text-gray-500 mt-1">Si la caja junta más efectivo, el punto de venta avisa que hay que hacer un retiro.</p></div>
        </div>
        <button type="submit" className="btn-primary flex items-center gap-2" disabled={mutation.isPending}><Save className="w-4 h-4" /> {mutation.isPending ? 'Guardando...' : 'Guardar Configuración'}</button>
      </form>
    </div>
  );
}
