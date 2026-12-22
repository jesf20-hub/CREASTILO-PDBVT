import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Printer, Search, Trash2, Tag } from 'lucide-react';
import toast from 'react-hot-toast';
import { productsApi } from '@/services/api';
import { svgCode128 } from '@/lib/code128';
import { imprimir } from '@/lib/hardware';

/**
 * Etiquetas de anaquel (Fase 4, ADR-014): nombre, precio y código de barras de los
 * productos elegidos, en hojas carta o en rollo de etiquetas. El código se dibuja aquí
 * (Code 128), así se imprime también sin internet.
 */
interface Renglon { id: number; nombre: string; codigo: string; precio: number; unidad: string; copias: number }

const FORMATOS = {
  carta: { t: 'Hoja carta (3 × 8)', pagina: '@page{size:letter;margin:10mm}', ancho: '63mm', alto: '31mm', columnas: 3 },
  rollo50: { t: 'Rollo 50 × 25 mm', pagina: '@page{size:50mm 25mm;margin:0}', ancho: '50mm', alto: '25mm', columnas: 1 },
  rollo58: { t: 'Rollo 58 × 40 mm', pagina: '@page{size:58mm 40mm;margin:0}', ancho: '58mm', alto: '40mm', columnas: 1 },
} as const;
type Formato = keyof typeof FORMATOS;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export function htmlEtiquetas(renglones: Renglon[], formato: Formato, empresa = ''): string {
  const f = FORMATOS[formato];
  const rollo = f.columnas === 1;
  const etiquetas = renglones.flatMap((r) => {
    let barras = '';
    try { barras = svgCode128(r.codigo, { alto: 40 }); } catch { barras = ''; }
    const una = `<div class="et"><div class="nom">${esc(r.nombre)}</div><div class="pre">$${r.precio.toFixed(2)}<small>${r.unidad ? ' / ' + esc(r.unidad) : ''}</small></div><div class="cb">${barras}</div><div class="cod">${esc(r.codigo)}${empresa ? ' · ' + esc(empresa) : ''}</div></div>`;
    return Array.from({ length: Math.max(1, r.copias) }, () => una);
  });
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><style>
${f.pagina}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Arial,Helvetica,sans-serif;color:#000}
.hoja{display:grid;grid-template-columns:repeat(${f.columnas},${f.ancho});${rollo ? '' : 'gap:2mm;'}}
.et{width:${f.ancho};height:${f.alto};padding:1.5mm 2mm;display:flex;flex-direction:column;overflow:hidden;${rollo ? 'page-break-after:always;' : 'border:1px dashed #bbb;break-inside:avoid;'}}
.nom{font-size:9pt;font-weight:bold;line-height:1.1;max-height:2.2em;overflow:hidden}
.pre{font-size:18pt;font-weight:bold;line-height:1.1;margin-top:.5mm}
.pre small{font-size:8pt;font-weight:normal}
.cb{flex:1;min-height:6mm;margin-top:.5mm}
.cb svg{width:100%;height:100%}
.cod{font-size:7pt;text-align:center;font-family:monospace}
</style></head><body><div class="hoja">${etiquetas.join('')}</div></body></html>`;
}

export default function EtiquetasAnaquelPage() {
  const [busca, setBusca] = useState('');
  const [renglones, setRenglones] = useState<Renglon[]>([]);
  const [formato, setFormato] = useState<Formato>('carta');
  const [imprimiendo, setImprimiendo] = useState(false);

  const { data: resultados } = useQuery({
    queryKey: ['etiquetas-busca', busca],
    queryFn: () => productsApi.list({ search: busca, limit: 10 }).then((r) => r.data?.data ?? []),
    enabled: busca.trim().length >= 2,
  });

  const agregar = (p: any) => {
    const codigo = p.codigoBarras || p.codigoInterno;
    if (!codigo) return toast.error('El producto no tiene código');
    setRenglones((rs) => rs.some((r) => r.id === p.id)
      ? rs.map((r) => (r.id === p.id ? { ...r, copias: r.copias + 1 } : r))
      : [...rs, { id: p.id, nombre: p.descripcionCorta || p.descripcion, codigo, precio: Number(p.precioMenudeo) || 0, unidad: p.unidadMedida?.abreviacion || '', copias: 1 }]);
    setBusca('');
  };

  const total = renglones.reduce((s, r) => s + r.copias, 0);

  const imprimirTodo = async () => {
    if (!renglones.length) return;
    setImprimiendo(true);
    try {
      await imprimir(htmlEtiquetas(renglones, formato), { esperaMs: 300 });
      toast.success(`${total} etiqueta${total === 1 ? '' : 's'} enviada${total === 1 ? '' : 's'}`);
    } catch (e: any) {
      toast.error(e?.message || 'No se pudo imprimir');
    } finally { setImprimiendo(false); }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Etiquetas de anaquel</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">Nombre, precio y código de barras para el anaquel. El precio es el de menudeo vigente.</p>
      </div>

      <div className="card space-y-3">
        <label htmlFor="busca-et" className="block text-sm text-gray-600 dark:text-gray-300">Agregar producto</label>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input id="busca-et" className="input-field pl-10" placeholder="Nombre, código interno o de barras" value={busca} onChange={(e) => setBusca(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && resultados?.[0]) { e.preventDefault(); agregar(resultados[0]); } }} />
        </div>
        {busca.trim().length >= 2 && resultados && (
          <ul className="max-h-60 divide-y overflow-y-auto rounded-lg border dark:divide-gray-700 dark:border-gray-700">
            {resultados.length === 0 && <li className="px-4 py-2 text-sm text-gray-500">Sin resultados</li>}
            {resultados.map((p: any) => (
              <li key={p.id}>
                <button type="button" onClick={() => agregar(p)} className="flex w-full items-center justify-between px-4 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-800">
                  <span>{p.descripcionCorta} <span className="ml-2 font-mono text-xs text-gray-400">{p.codigoBarras || p.codigoInterno}</span></span>
                  <span className="font-medium">${Number(p.precioMenudeo).toFixed(2)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card overflow-hidden p-0">
        <table className="w-full text-sm">
          <thead className="border-b bg-gray-50 dark:border-gray-700 dark:bg-gray-800">
            <tr>
              <th className="px-4 py-3 text-left font-medium text-gray-500">Producto</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500">Código</th>
              <th className="px-4 py-3 text-right font-medium text-gray-500">Precio</th>
              <th className="w-28 px-4 py-3 text-center font-medium text-gray-500">Copias</th>
              <th className="w-12"><span className="sr-only">Quitar</span></th>
            </tr>
          </thead>
          <tbody className="divide-y dark:divide-gray-700">
            {renglones.length === 0 && (
              <tr><td colSpan={5} className="py-10 text-center text-gray-400"><Tag className="mx-auto mb-2 h-8 w-8 opacity-40" />Busca productos para agregarlos</td></tr>
            )}
            {renglones.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-2">{r.nombre}</td>
                <td className="px-4 py-2 font-mono text-xs">{r.codigo}</td>
                <td className="px-4 py-2 text-right">${r.precio.toFixed(2)}</td>
                <td className="px-4 py-2">
                  <input type="number" min={1} max={100} aria-label={`Copias de ${r.nombre}`} className="input-field w-20 text-center" value={r.copias}
                    onChange={(e) => { const n = Math.min(100, Math.max(1, Math.floor(Number(e.target.value) || 1))); setRenglones((rs) => rs.map((x) => (x.id === r.id ? { ...x, copias: n } : x))); }} />
                </td>
                <td className="px-2 py-2">
                  <button type="button" aria-label={`Quitar ${r.nombre}`} onClick={() => setRenglones((rs) => rs.filter((x) => x.id !== r.id))} className="text-red-500 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="block text-sm">
          <span className="mb-1 block text-gray-600 dark:text-gray-300">Papel</span>
          <select className="input-field" value={formato} onChange={(e) => setFormato(e.target.value as Formato)}>
            {(Object.keys(FORMATOS) as Formato[]).map((k) => <option key={k} value={k}>{FORMATOS[k].t}</option>)}
          </select>
        </label>
        <button type="button" onClick={imprimirTodo} disabled={!renglones.length || imprimiendo} className="btn-primary flex items-center gap-2">
          <Printer className="h-4 w-4" /> {imprimiendo ? 'Imprimiendo…' : `Imprimir ${total} etiqueta${total === 1 ? '' : 's'}`}
        </button>
        {renglones.length > 0 && <button type="button" onClick={() => setRenglones([])} className="btn-secondary text-sm">Vaciar</button>}
      </div>

      {renglones.length > 0 && (
        <div className="card">
          <h2 className="mb-2 text-sm font-semibold text-gray-600 dark:text-gray-300">Vista previa</h2>
          <iframe title="Vista previa de las etiquetas" className="h-80 w-full rounded border bg-white dark:border-gray-700" srcDoc={htmlEtiquetas(renglones.map((r) => ({ ...r, copias: 1 })), formato)} />
        </div>
      )}
    </div>
  );
}
