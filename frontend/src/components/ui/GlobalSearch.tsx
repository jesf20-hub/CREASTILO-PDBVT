import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { Search, Package, Users, Receipt, Truck, Loader2 } from 'lucide-react';

interface SearchResult {
  id: number;
  type: 'product' | 'client' | 'sale' | 'provider';
  label: string;
  secondary: string;
  link: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function GlobalSearch({ open, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (open) {
      setQuery('');
      setResults([]);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!query.trim()) {
      setResults([]);
      return;
    }
    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const [prod, cli, sales, prov] = await Promise.allSettled([
          api.get('/products', { params: { search: query, limit: 5 } }).then(r => r.data?.data || r.data || []),
          api.get('/clients', { params: { search: query, limit: 5 } }).then(r => r.data?.data || r.data || []),
          api.get('/sales', { params: { search: query, limit: 5 } }).then(r => r.data?.data || r.data || []),
          api.get('/providers', { params: { search: query, limit: 5 } }).then(r => r.data?.data || r.data || []),
        ]);

        const items: SearchResult[] = [];

        (prod.status === 'fulfilled' ? prod.value : []).forEach((p: any) => {
          items.push({
            id: p.id,
            type: 'product',
            label: p.nombre || p.descripcion || `Producto #${p.id}`,
            secondary: p.codigo || p.sku || '',
            link: `/products/${p.id}`,
          });
        });

        (cli.status === 'fulfilled' ? cli.value : []).forEach((c: any) => {
          items.push({
            id: c.id,
            type: 'client',
            label: c.razonSocial || c.nombreComercial || `Cliente #${c.id}`,
            secondary: c.rfc || c.codigo || '',
            link: `/clients/${c.id}`,
          });
        });

        (sales.status === 'fulfilled' ? sales.value : []).forEach((s: any) => {
          items.push({
            id: s.id,
            type: 'sale',
            label: s.folio || `Venta #${s.id}`,
            secondary: s.cliente?.razonSocial || new Date(s.createdAt).toLocaleDateString(),
            link: `/sales`,
          });
        });

        (prov.status === 'fulfilled' ? prov.value : []).forEach((pr: any) => {
          items.push({
            id: pr.id,
            type: 'provider',
            label: pr.razonSocial || pr.nombreComercial || `Proveedor #${pr.id}`,
            secondary: pr.rfc || pr.codigo || '',
            link: `/providers`,
          });
        });

        setResults(items);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 300);
  }, [query]);

  const handleSelect = useCallback((item: SearchResult) => {
    navigate(item.link);
    onClose();
  }, [navigate, onClose]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
  }, [onClose]);

  const typeIcon = (type: string) => {
    switch (type) {
      case 'product': return <Package className="w-4 h-4" />;
      case 'client': return <Users className="w-4 h-4" />;
      case 'sale': return <Receipt className="w-4 h-4" />;
      case 'provider': return <Truck className="w-4 h-4" />;
      default: return <Search className="w-4 h-4" />;
    }
  };

  const typeColor = (type: string) => {
    switch (type) {
      case 'product': return 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300';
      case 'client': return 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300';
      case 'sale': return 'bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300';
      case 'provider': return 'bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-300';
      default: return '';
    }
  };

  const groupResults = () => {
    const groups: Record<string, { label: string; items: SearchResult[] }> = {
      product: { label: 'Productos', items: [] },
      client: { label: 'Clientes', items: [] },
      sale: { label: 'Ventas', items: [] },
      provider: { label: 'Proveedores', items: [] },
    };
    results.forEach((r) => groups[r.type].items.push(r));
    return Object.values(groups).filter(g => g.items.length > 0);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[15vh]" onClick={onClose}>
      <div className="fixed inset-0 bg-black/60" />
      <div
        className="relative w-full max-w-xl bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-200 dark:border-gray-700">
          {loading ? (
            <Loader2 className="w-5 h-5 text-primary-500 animate-spin" />
          ) : (
            <Search className="w-5 h-5 text-gray-400" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Buscar productos, clientes, ventas, proveedores..."
            className="flex-1 bg-transparent outline-none text-gray-900 dark:text-white placeholder-gray-400 text-sm"
          />
          <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 text-xs text-gray-400 bg-gray-100 dark:bg-gray-700 rounded border border-gray-300 dark:border-gray-600">ESC</kbd>
        </div>

        {results.length > 0 && (
          <div className="max-h-80 overflow-y-auto p-2">
            {groupResults().map((group) => (
              <div key={group.label} className="mb-1">
                <div className="px-3 py-1.5 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                  {group.label}
                </div>
                {group.items.map((item) => (
                  <button
                    key={`${item.type}-${item.id}`}
                    onClick={() => handleSelect(item)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-left hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                  >
                    <span className={`flex items-center justify-center w-8 h-8 rounded-lg ${typeColor(item.type)}`}>
                      {typeIcon(item.type)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-gray-900 dark:text-white truncate">{item.label}</p>
                      {item.secondary && (
                        <p className="text-xs text-gray-400 truncate">{item.secondary}</p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}

        {!loading && query.trim() && results.length === 0 && (
          <div className="px-4 py-8 text-center text-sm text-gray-400">
            Sin resultados para "{query}"
          </div>
        )}

        {!query.trim() && (
          <div className="px-4 py-8 text-center text-sm text-gray-400">
            Escribe para buscar en todo el sistema
          </div>
        )}
      </div>
    </div>
  );
}
