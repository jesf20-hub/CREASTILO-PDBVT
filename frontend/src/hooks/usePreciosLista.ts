import { useEffect, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { preciosApi } from '@/services/api';

/** Renglón de venta, pedido o cotización que puede tomar su precio de la lista del cliente. */
export interface RenglonConPrecio {
  productoId: number;
  cantidad: number;
  precioUnitario: number;
  /** El usuario escribió el precio: ya no se recalcula. */
  precioManual?: boolean;
  /** Texto corto de dónde salió el precio ("Lista Tienditas desde 12"). */
  origenPrecio?: string;
}

type Base = 'MENUDEO' | 'MAYOREO' | 'DISTRIBUIDOR';

/**
 * Pone a cada renglón el precio que le toca al cliente por su lista y la cantidad (ADR-014).
 * Se recalcula cuando cambian el cliente, los productos o las cantidades; los renglones con
 * precio escrito a mano se respetan. Si falla (sin permiso, sin red), se quedan los precios
 * que había.
 */
export function usePreciosLista<T extends RenglonConPrecio>(
  clienteId: number | null | undefined,
  items: T[],
  setItems: Dispatch<SetStateAction<T[]>>,
  basePorOmision: Base = 'MENUDEO',
) {
  const pendientes = items.filter((i) => !i.precioManual);
  const clave = JSON.stringify([clienteId ?? null, basePorOmision, pendientes.map((i) => [i.productoId, i.cantidad])]);
  const ultima = useRef('');

  useEffect(() => {
    if (!pendientes.length || clave === ultima.current) return;
    let vigente = true;
    const t = setTimeout(async () => {
      try {
        const r = await preciosApi.resolver({
          clienteId: clienteId ?? undefined,
          basePorOmision,
          items: pendientes.map((i) => ({ productoId: i.productoId, cantidad: i.cantidad > 0 ? i.cantidad : 1 })),
        });
        if (!vigente) return;
        ultima.current = clave;
        const resultados: any[] = r.data;
        // La respuesta viene en el mismo orden que la petición.
        const porClave = new Map<string, any>();
        pendientes.forEach((p, idx) => porClave.set(`${p.productoId}:${p.cantidad}`, resultados[idx]));
        setItems((prev) => prev.map((it) => {
          if (it.precioManual) return it;
          const res = porClave.get(`${it.productoId}:${it.cantidad}`);
          if (!res) return it;
          const origenPrecio = res.origen === 'LISTA'
            ? `Lista ${res.lista}${res.cantidadMinima > 1 ? ` desde ${res.cantidadMinima}` : ''}`
            : res.lista ? `Lista ${res.lista} (${res.base.toLowerCase()})` : undefined;
          if (Math.abs(Number(it.precioUnitario) - res.precio) < 0.00005 && it.origenPrecio === origenPrecio) return it;
          return { ...it, precioUnitario: res.precio, origenPrecio };
        }));
      } catch {
        /* sin cambio: se conservan los precios que ya tenían */
      }
    }, 200);
    return () => { vigente = false; clearTimeout(t); };
    // `clave` resume cliente, productos y cantidades.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);
}
