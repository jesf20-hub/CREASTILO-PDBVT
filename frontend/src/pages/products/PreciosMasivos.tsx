import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { productsApi } from '@/services/api';
import { providersApi } from '@/services/api';
import { DollarSign, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';

const CAMPOS_PRECIO = [
  { value: 'precioMenudeo', label: 'Precio Menudeo' },
  { value: 'precioMayoreo', label: 'Precio Mayoreo' },
  { value: 'precioCompra', label: 'Precio Compra' },
  { value: 'precioDistribuidor', label: 'Precio Distribuidor' },
];

export default function PreciosMasivos() {
  const queryClient = useQueryClient();
  const [tipo, setTipo] = useState<'PORCENTAJE' | 'FIJO'>('PORCENTAJE');
  const [accion, setAccion] = useState<'AUMENTAR' | 'DISMINUIR' | 'ESTABLECER'>('AUMENTAR');
  const [valor, setValor] = useState('');
  const [campo, setCampo] = useState('precioMenudeo');
  const [categoriaId, setCategoriaId] = useState('');
  const [proveedorId, setProveedorId] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);

  const { data: categories } = useQuery({
    queryKey: ['products', 'categories'],
    queryFn: () => productsApi.categories().then((r) => r.data),
  });

  const { data: providers } = useQuery({
    queryKey: ['providers'],
    queryFn: () => providersApi.list({ limit: 200 }).then((r) => r.data),
  });

  const updateMutation = useMutation({
    mutationFn: (data: any) => productsApi.updatePrices(data),
    onSuccess: (res: any) => {
      const r = res.data || res;
      toast.success(r.mensaje || `${r.actualizados} productos actualizados`);
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setShowConfirm(false);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Error al actualizar precios');
      setShowConfirm(false);
    },
  });

  const handleSubmit = () => {
    const payload: any = {
      tipo,
      accion,
      valor: parseFloat(valor),
      campo,
    };
    if (categoriaId) payload.categoriaId = Number(categoriaId);
    if (proveedorId) payload.proveedorId = Number(proveedorId);
    updateMutation.mutate(payload);
  };

  const campoLabel = CAMPOS_PRECIO.find((c) => c.value === campo)?.label || campo;
  const accionLabel = accion === 'AUMENTAR' ? 'Aumentar' : accion === 'DISMINUIR' ? 'Disminuir' : 'Establecer';

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="page-title">Actualizacion Masiva de Precios</h1>
        <p className="text-sm text-gray-500 mt-1">Modifica precios de multiples productos simultaneamente.</p>
      </div>

      <div className="card space-y-5">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Tipo de Ajuste</label>
          <div className="flex gap-2">
            <button onClick={() => { setTipo('PORCENTAJE'); if (accion === 'ESTABLECER') setAccion('AUMENTAR'); }} className={`flex-1 py-2 px-4 rounded-lg text-sm font-medium border ${tipo === 'PORCENTAJE' ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-gray-200 text-gray-600'}`}>Porcentaje (%)</button>
            <button onClick={() => setTipo('FIJO')} className={`flex-1 py-2 px-4 rounded-lg text-sm font-medium border ${tipo === 'FIJO' ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-gray-200 text-gray-600'}`}>Monto Fijo ($)</button>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Accion</label>
          <div className="flex gap-2">
            {(['AUMENTAR', 'DISMINUIR', 'ESTABLECER'] as const).map((a) => (
              <button
                key={a}
                onClick={() => setAccion(a)}
                disabled={tipo === 'PORCENTAJE' && a === 'ESTABLECER'}
                className={`flex-1 py-2 px-4 rounded-lg text-sm font-medium border ${accion === a ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-gray-200 text-gray-600'} ${tipo === 'PORCENTAJE' && a === 'ESTABLECER' ? 'opacity-40 cursor-not-allowed' : ''}`}
              >
                {a === 'AUMENTAR' ? 'Aumentar' : a === 'DISMINUIR' ? 'Disminuir' : 'Establecer'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Valor</label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm font-medium">
              {tipo === 'PORCENTAJE' ? '%' : '$'}
            </span>
            <input
              type="number"
              step="0.01"
              min="0"
              className="input-field pl-8"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder={tipo === 'PORCENTAJE' ? 'Ej: 10' : 'Ej: 5.50'}
            />
          </div>
          {valor && (
            <p className="text-xs text-gray-500 mt-1">
              {accionLabel} {tipo === 'PORCENTAJE' ? `${valor}%` : `$${parseFloat(valor).toFixed(2)}`} al campo <strong>{campoLabel}</strong>
            </p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Campo a Modificar</label>
          <select className="input-field" value={campo} onChange={(e) => setCampo(e.target.value)}>
            {CAMPOS_PRECIO.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Categoria (opcional)</label>
            <select className="input-field" value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
              <option value="">Todas las categorias</option>
              {(categories || []).map((c: any) => (
                <option key={c.id} value={c.id}>{c.nombre}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Proveedor (opcional)</label>
            <select className="input-field" value={proveedorId} onChange={(e) => setProveedorId(e.target.value)}>
              <option value="">Todos los proveedores</option>
              {(providers?.data || providers || []).map((p: any) => (
                <option key={p.id} value={p.id}>{p.razonSocial}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            onClick={() => {
              if (!valor || parseFloat(valor) <= 0) { toast.error('Ingresa un valor valido'); return; }
              setShowConfirm(true);
            }}
            disabled={updateMutation.isPending}
            className="btn-primary flex items-center gap-2"
          >
            <DollarSign className="w-4 h-4" />
            {updateMutation.isPending ? 'Actualizando...' : 'Actualizar Precios'}
          </button>
        </div>
      </div>

      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 mx-4">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-amber-100 rounded-full flex items-center justify-center">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <h3 className="font-semibold text-lg">Confirmar Actualizacion</h3>
                <p className="text-sm text-gray-500">Esta accion modificara precios de productos activos.</p>
              </div>
            </div>
            <div className="bg-gray-50 rounded-lg p-4 text-sm space-y-2 mb-4">
              <div className="flex justify-between"><span className="text-gray-500">Accion:</span><span className="font-medium">{accionLabel}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Tipo:</span><span className="font-medium">{tipo === 'PORCENTAJE' ? 'Porcentaje' : 'Monto Fijo'}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Valor:</span><span className="font-medium">{tipo === 'PORCENTAJE' ? `${parseFloat(valor)}%` : `$${parseFloat(valor).toFixed(2)}`}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Campo:</span><span className="font-medium">{campoLabel}</span></div>
              {categoriaId && <div className="flex justify-between"><span className="text-gray-500">Categoria:</span><span className="font-medium">{(categories || []).find((c: any) => c.id === Number(categoriaId))?.nombre}</span></div>}
              {proveedorId && <div className="flex justify-between"><span className="text-gray-500">Proveedor:</span><span className="font-medium">{((providers?.data || providers) as any[] || []).find((p: any) => p.id === Number(proveedorId))?.razonSocial}</span></div>}
            </div>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setShowConfirm(false)} className="btn-secondary">Cancelar</button>
              <button onClick={handleSubmit} disabled={updateMutation.isPending} className="btn-primary bg-amber-600 hover:bg-amber-700">
                {updateMutation.isPending ? 'Actualizando...' : 'Si, Actualizar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
