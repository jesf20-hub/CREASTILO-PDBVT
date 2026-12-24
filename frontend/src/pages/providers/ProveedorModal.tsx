import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import toast from 'react-hot-toast';
import { providersApi } from '@/services/api';
import { errorDe } from '@/pages/products/captura';

/** RFC: 3 letras (moral) o 4 (física), fecha AAMMDD y homoclave de 3. El servidor revisa lo mismo. */
const RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/;
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const OPCIONALES = ['nombreComercial', 'contactoNombre', 'contactoEmail', 'contactoTelefono', 'direccion', 'ciudad', 'estado'] as const;
type Opcional = (typeof OPCIONALES)[number];
type Form = Record<'codigo' | 'rfc' | 'razonSocial' | Opcional | 'diasCredito' | 'limiteCredito' | 'estatus', string>;

const ETIQUETAS: Record<Opcional, string> = {
  nombreComercial: 'Nombre comercial', contactoNombre: 'Contacto', contactoEmail: 'Correo', contactoTelefono: 'Teléfono',
  direccion: 'Dirección', ciudad: 'Ciudad', estado: 'Estado',
};

function inicial(p: any | null): Form {
  const texto = (v: unknown) => (v == null ? '' : String(v));
  return {
    codigo: texto(p?.codigo), rfc: texto(p?.rfc), razonSocial: texto(p?.razonSocial),
    ...(Object.fromEntries(OPCIONALES.map((k) => [k, texto(p?.[k])])) as Record<Opcional, string>),
    diasCredito: p ? texto(p.diasCredito) : '30', limiteCredito: p ? String(Number(p.limiteCredito ?? 0)) : '0',
    estatus: texto(p?.estatus) || 'ACTIVO',
  };
}

/** Por qué no se puede guardar, o null. */
function errorDelForm(f: Form, nuevo: boolean): string | null {
  if (nuevo) {
    if (!f.codigo.trim()) return 'Escribe el código';
    if (f.codigo.trim().length > 20) return 'El código lleva hasta 20 caracteres';
    if (!RFC.test(f.rfc.trim().toUpperCase())) return 'El RFC no es válido: 12 caracteres (moral) o 13 (física), como ABC010101AB1';
  }
  if (!f.razonSocial.trim()) return 'Escribe la razón social';
  if (f.contactoEmail.trim() && !CORREO.test(f.contactoEmail.trim())) return 'El correo no es válido';
  if (!/^\d+$/.test(f.diasCredito.trim())) return 'Los días de crédito son un número entero, 0 o más';
  if (!/^\d+(\.\d{1,2})?$/.test(f.limiteCredito.trim())) return 'El límite de crédito es un importe, 0 o más';
  return null;
}

/**
 * Alta y edición de un proveedor. En la edición no se cambian código ni RFC (el servidor no los
 * acepta) y un dato que se borra se manda como null para que se borre también en la base.
 */
export default function ProveedorModal({ proveedor, onClose }: { proveedor: any | null; onClose: () => void }) {
  const nuevo = !proveedor;
  const [f, setF] = useState<Form>(() => inicial(proveedor));
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const cambiar = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const guardar = useMutation({
    mutationFn: (datos: Record<string, unknown>) => (nuevo ? providersApi.create(datos) : providersApi.update(proveedor.id, datos)),
    onSuccess: () => {
      toast.success(nuevo ? 'Proveedor dado de alta' : 'Proveedor guardado');
      queryClient.invalidateQueries({ queryKey: ['providers'] });
      onClose();
    },
    onError: (e: any) => toast.error(errorDe(e)),
  });

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    const motivo = errorDelForm(f, nuevo);
    setError(motivo);
    if (motivo) return;
    const datos: Record<string, unknown> = nuevo
      ? { codigo: f.codigo.trim(), rfc: f.rfc.trim().toUpperCase(), razonSocial: f.razonSocial.trim() }
      : { razonSocial: f.razonSocial.trim() };
    for (const k of OPCIONALES) {
      const v = f[k].trim();
      if (v) datos[k] = v;
      else if (!nuevo && proveedor[k] != null && proveedor[k] !== '') datos[k] = null;
    }
    datos.diasCredito = Number(f.diasCredito);
    datos.limiteCredito = Number(f.limiteCredito);
    if (!nuevo) datos.estatus = f.estatus;
    guardar.mutate(datos);
  };

  const input = (k: keyof Form, etiqueta: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={`prov-${k}`} className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">{etiqueta}</label>
      <input id={`prov-${k}`} value={f[k]} onChange={cambiar(k)} className={`input-field ${extra.readOnly ? 'bg-gray-100 dark:bg-gray-800' : ''}`} {...extra} />
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="prov-titulo" className="bg-white dark:bg-gray-900 rounded-xl shadow-xl w-full max-w-2xl max-h-full overflow-y-auto p-6">
        <div className="flex justify-between items-center mb-4">
          <h2 id="prov-titulo" className="text-lg font-semibold">{nuevo ? 'Nuevo proveedor' : `Editar ${proveedor.razonSocial}`}</h2>
          <button onClick={onClose} aria-label="Cerrar" className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={enviar} noValidate className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {input('codigo', 'Código', { readOnly: !nuevo, maxLength: 20 })}
            {input('rfc', 'RFC', { readOnly: !nuevo, maxLength: 15 })}
            <div className="sm:col-span-2">{input('razonSocial', 'Razón social')}</div>
            {OPCIONALES.map((k) => <div key={k} className={k === 'direccion' ? 'sm:col-span-2' : ''}>{input(k, ETIQUETAS[k], k === 'contactoEmail' ? { type: 'email' } : {})}</div>)}
            {input('diasCredito', 'Días de crédito', { inputMode: 'numeric' })}
            {input('limiteCredito', 'Límite de crédito', { inputMode: 'decimal' })}
            {!nuevo && (
              <div>
                <label htmlFor="prov-estatus" className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">Estatus</label>
                <select id="prov-estatus" value={f.estatus} onChange={cambiar('estatus')} className="input-field">
                  <option value="ACTIVO">ACTIVO</option>
                  <option value="INACTIVO">INACTIVO</option>
                  <option value="SUSPENDIDO">SUSPENDIDO</option>
                </select>
              </div>
            )}
          </div>
          {nuevo && <p className="text-xs text-gray-500 dark:text-gray-400">El código y el RFC no se pueden cambiar después.</p>}
          {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="btn-secondary">Cancelar</button>
            <button type="submit" disabled={guardar.isPending} className="btn-primary">{guardar.isPending ? 'Guardando...' : 'Guardar'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
