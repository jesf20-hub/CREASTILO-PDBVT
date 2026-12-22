import { useRef, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';

/** ¿El backend pidió PIN de supervisor? (AutorizacionRequeridaException, HTTP 409) */
export function esAutorizacionRequerida(err: any): boolean {
  return err?.response?.data?.codigo === 'AUTORIZACION_REQUERIDA';
}

const TITULOS: Record<string, string> = {
  BAJO_MARGEN: 'Precio abajo del margen',
  CREDITO_EXCEDIDO: 'Crédito excedido',
  CANCELAR_VENTA: 'Cancelar venta',
  RETIRO_CAJA: 'Retiro de efectivo',
};

/**
 * Pide el PIN de un supervisor cuando el backend lo exige, y reintenta la operación con él.
 *
 *   const pin = usePinAutorizacion();
 *   onError: (err) => { if (!pin.solicitar(err, (p) => mutate({ ...datos, pinSupervisor: p }))) toast.error(...) }
 *   ...
 *   {pin.modal}
 */
export function usePinAutorizacion() {
  const [estado, setEstado] = useState<{ titulo: string; mensaje: string } | null>(null);
  const [pin, setPin] = useState('');
  const reintentar = useRef<(pin: string) => void>(() => {});

  const solicitar = (err: any, onPin: (pin: string) => void): boolean => {
    if (!esAutorizacionRequerida(err)) return false;
    const data = err.response.data;
    reintentar.current = onPin;
    setPin('');
    setEstado({ titulo: TITULOS[data.accion] || 'Autorización de supervisor', mensaje: data.message });
    return true;
  };

  const cerrar = () => { setEstado(null); setPin(''); };

  const modal = estado ? (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60]" onClick={cerrar}>
      <div className="bg-white rounded-xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="pin-titulo">
        <div className="flex justify-between items-start mb-3">
          <h3 id="pin-titulo" className="font-semibold flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-600" /> {estado.titulo}
          </h3>
          <button onClick={cerrar} aria-label="Cerrar"><X className="w-5 h-5" /></button>
        </div>
        <p className="text-sm text-gray-600 mb-4">{estado.mensaje}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!/^\d{4,6}$/.test(pin)) return;
            const p = pin;
            cerrar();
            reintentar.current(p);
          }}
        >
          <label className="block text-sm font-medium mb-1" htmlFor="pin-supervisor">PIN del supervisor</label>
          <input
            id="pin-supervisor"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            className="input-field text-center text-2xl tracking-[0.5em] mb-4"
          />
          <button type="submit" className="btn-primary w-full" disabled={!/^\d{4,6}$/.test(pin)}>Autorizar</button>
        </form>
      </div>
    </div>
  ) : null;

  return { solicitar, modal };
}
