import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes, Plus, Save, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { productsApi } from '@/services/api';

/**
 * Paquete (combo): al venderse saca sus componentes del inventario por PEPS. Vigencia y
 * máximo por venta opcionales. Sin componentes el producto deja de ser paquete (ADR-014).
 */

type Comp = { productoId: number; descripcion: string; codigo: string; cantidad: number; costo: number; precio: number };
const dinero = (n: number) => '$' + (Number(n) || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function PaqueteCard({ productoId, precioPaquete }: { productoId: number; precioPaquete: number }) {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['paquete', productoId],
    queryFn: () => productsApi.paquete(productoId).then((r) => r.data),
  });
  const [comps, setComps] = useState<Comp[]>([]);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [max, setMax] = useState('');
  const [buscar, setBuscar] = useState('');
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    if (!data) return;
    setComps(data.componentes.map((c: any) => ({
      productoId: c.productoComponente.id, descripcion: c.productoComponente.descripcionCorta,
      codigo: c.productoComponente.codigoInterno, cantidad: Number(c.cantidad),
      costo: Number(c.productoComponente.precioCompra ?? 0), precio: Number(c.productoComponente.precioMenudeo ?? 0),
    })));
    setDesde(data.paqueteDesde ?? '');
    setHasta(data.paqueteHasta ?? '');
    setMax(data.paqueteMaxPorVenta != null ? String(Number(data.paqueteMaxPorVenta)) : '');
    setAbierto(data.esCompuesto);
  }, [data]);

  const { data: encontrados = [] } = useQuery({
    queryKey: ['paquete-buscar', buscar],
    queryFn: () => productsApi.list({ search: buscar, limit: 8 }).then((r) => r.data?.data ?? []),
    enabled: buscar.trim().length >= 2,
  });

  const guardar = useMutation({
    mutationFn: () => productsApi.guardarPaquete(productoId, {
      componentes: comps.map((c) => ({ productoId: c.productoId, cantidad: c.cantidad })),
      desde: desde || null, hasta: hasta || null, maxPorVenta: max ? Number(max) : null,
    }),
    onSuccess: () => {
      toast.success(comps.length ? 'Paquete guardado' : 'Ya no es paquete');
      qc.invalidateQueries({ queryKey: ['paquete', productoId] });
      qc.invalidateQueries({ queryKey: ['product'] });
    },
    onError: (e: any) => {
      const m = e?.response?.data?.message;
      toast.error(Array.isArray(m) ? m.join(', ') : m || 'No se pudo guardar el paquete');
    },
  });

  const costo = comps.reduce((s, c) => s + c.cantidad * c.costo, 0);
  const sueltos = comps.reduce((s, c) => s + c.cantidad * c.precio, 0);

  if (!abierto) {
    return (
      <div className="border-t pt-4 flex items-center justify-between">
        <p className="text-sm text-gray-500">Este producto no es un paquete.</p>
        <button className="btn-secondary text-sm flex items-center gap-1" onClick={() => setAbierto(true)}>
          <Boxes className="w-4 h-4" /> Convertir en paquete
        </button>
      </div>
    );
  }

  return (
    <div className="border-t pt-4 space-y-3">
      <h3 className="font-semibold flex items-center gap-2"><Boxes className="w-5 h-5" /> Paquete</h3>
      <p className="text-xs text-gray-500">Al venderlo se descuentan estos productos del inventario. El paquete no lleva existencia propia.</p>

      <table className="w-full text-sm">
        <thead><tr className="text-left text-gray-500 text-xs"><th className="py-1">Producto</th><th className="w-28">Cantidad</th><th className="text-right">Costo</th><th className="w-8" /></tr></thead>
        <tbody>
          {comps.map((c, i) => (
            <tr key={c.productoId} className="border-t">
              <td className="py-1">{c.descripcion} <span className="text-xs text-gray-400 font-mono">{c.codigo}</span></td>
              <td>
                <input type="number" min={0.0001} step="any" className="input-field py-1 w-24" value={c.cantidad} aria-label={`Cantidad de ${c.descripcion}`}
                  onChange={(e) => setComps(comps.map((x, j) => (j === i ? { ...x, cantidad: Number(e.target.value) } : x)))} />
              </td>
              <td className="text-right">{dinero(c.cantidad * c.costo)}</td>
              <td className="text-right">
                <button className="text-red-500 hover:text-red-700" aria-label={`Quitar ${c.descripcion}`} onClick={() => setComps(comps.filter((_, j) => j !== i))}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </td>
            </tr>
          ))}
          {!comps.length && <tr><td colSpan={4} className="py-2 text-gray-400">Agrega los productos que lleva.</td></tr>}
        </tbody>
      </table>

      <div className="relative">
        <input className="input-field" placeholder="Agregar producto (código o nombre)" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        {buscar.trim().length >= 2 && encontrados.length > 0 && (
          <div className="absolute z-10 mt-1 w-full bg-white dark:bg-gray-800 border rounded-lg shadow-lg max-h-56 overflow-auto">
            {encontrados.filter((p: any) => p.id !== productoId && !comps.some((c) => c.productoId === p.id)).map((p: any) => (
              <button key={p.id} disabled={p.esCompuesto} className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-700 disabled:text-gray-400 flex items-center justify-between"
                onClick={() => {
                  setComps([...comps, { productoId: p.id, descripcion: p.descripcionCorta, codigo: p.codigoInterno, cantidad: 1, costo: Number(p.precioCompra ?? 0), precio: Number(p.precioMenudeo ?? 0) }]);
                  setBuscar('');
                }}>
                <span><Plus className="w-3 h-3 inline mr-1" />{p.descripcionCorta}</span>
                <span className="text-xs text-gray-400">{p.esCompuesto ? 'es paquete' : p.codigoInterno}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3">
        <label className="text-xs text-gray-500 dark:text-gray-400 block">Se vende desde<input type="date" className="input-field mt-1" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
        <label className="text-xs text-gray-500 dark:text-gray-400 block">Hasta<input type="date" className="input-field mt-1" value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
        <label className="text-xs text-gray-500 dark:text-gray-400 block">Máximo por venta<input type="number" min={1} step="any" className="input-field mt-1" placeholder="Sin límite" value={max} onChange={(e) => setMax(e.target.value)} /></label>
      </div>

      <div className="grid grid-cols-3 gap-3 text-sm">
        <div className="p-2 bg-gray-50 dark:bg-gray-700 rounded"><span className="text-xs text-gray-500 block">Costo de lo que lleva</span>{dinero(costo)}</div>
        <div className="p-2 bg-gray-50 dark:bg-gray-700 rounded"><span className="text-xs text-gray-500 block">Sueltos costarían</span>{dinero(sueltos)}</div>
        <div className={`p-2 rounded ${precioPaquete < costo ? 'bg-red-50 text-red-700 dark:bg-red-900/40 dark:text-red-300' : 'bg-green-50 text-green-700 dark:bg-green-900/40 dark:text-green-300'}`}>
          <span className="text-xs block opacity-75">Precio del paquete</span>{dinero(precioPaquete)}
          {precioPaquete < costo && <span className="block text-xs">Abajo del costo</span>}
        </div>
      </div>

      <div className="flex justify-end">
        <button className="btn-primary flex items-center gap-1" disabled={guardar.isPending || comps.some((c) => !(c.cantidad > 0))} onClick={() => guardar.mutate()}>
          <Save className="w-4 h-4" /> Guardar paquete
        </button>
      </div>
    </div>
  );
}
