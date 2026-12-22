import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { productsApi } from '@/services/api';
import { Plus, Edit2, Search, Package, X, Upload, Printer } from 'lucide-react';
import ExportButton from '@/components/ui/ExportButton';
import BarcodeLabel from './BarcodeLabel';
import toast from 'react-hot-toast';

interface ProductForm {
  codigoInterno: string;
  codigoBarras: string;
  descripcionCorta: string;
  descripcionLarga: string;
  categoriaId: number | '';
  marcaId: number | '';
  unidadMedidaId: number | '';
  precioCompra: number;
  precioMenudeo: number;
  precioMayoreo: number;
  cantMayoreoDesde: number;
  ivaTasa: number;
  iepsTasa: number;
  estatus: string;
  esPerecedero: boolean;
  esFraccion: boolean;
  aplicaIVA: boolean;
  claveProdServ: string;
  aplicaLote: boolean;
  ventaPorPeso: boolean;
  margenMinimo: string; // '' = usa el margen general
}

const defaultForm: ProductForm = {
  codigoInterno: '', codigoBarras: '', descripcionCorta: '', descripcionLarga: '',
  categoriaId: '', marcaId: '', unidadMedidaId: '',
  precioCompra: 0, precioMenudeo: 0, precioMayoreo: 0, cantMayoreoDesde: 0,
  ivaTasa: 16, iepsTasa: 0, estatus: 'ACTIVO',
  esPerecedero: false, esFraccion: false, aplicaIVA: true,
  claveProdServ: '',
  aplicaLote: false, ventaPorPeso: false, margenMinimo: '',
};

export default function ProductsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<ProductForm>(defaultForm);

  const { data, isLoading } = useQuery({
    queryKey: ['products', search, page],
    queryFn: () => productsApi.list({ search, page, limit: 20 }).then((r) => r.data),
  });

  const { data: categories } = useQuery({
    queryKey: ['products', 'categories'],
    queryFn: () => productsApi.categories().then((r) => r.data),
    enabled: showModal,
  });

  const { data: brands } = useQuery({
    queryKey: ['products', 'brands'],
    queryFn: () => productsApi.brands().then((r) => r.data),
    enabled: showModal,
  });

  const { data: units } = useQuery({
    queryKey: ['products', 'units'],
    queryFn: () => productsApi.units().then((r) => r.data),
    enabled: showModal,
  });

  const { data: productDetail } = useQuery({
    queryKey: ['product', editingId],
    queryFn: () => productsApi.get(editingId!).then((r) => r.data),
    enabled: editingId !== null && showModal,
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => productsApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      toast.success('Producto creado');
      closeModal();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al crear'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => productsApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      toast.success('Producto actualizado');
      closeModal();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Error al actualizar'),
  });

  const openCreate = () => {
    setEditingId(null);
    setForm(defaultForm);
    setShowModal(true);
  };

  const openEdit = (id: number) => {
    setEditingId(id);
    setForm(defaultForm);
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingId(null);
    setForm(defaultForm);
  };

  useEffect(() => {
    if (productDetail) {
      setForm({
        codigoInterno: productDetail.codigoInterno || '',
        codigoBarras: productDetail.codigoBarras || '',
        descripcionCorta: productDetail.descripcionCorta || '',
        descripcionLarga: productDetail.descripcionLarga || '',
        categoriaId: productDetail.categoriaId ?? '',
        marcaId: productDetail.marcaId ?? '',
        unidadMedidaId: productDetail.unidadMedidaId ?? '',
        precioCompra: Number(productDetail.precioCompra || 0),
        precioMenudeo: Number(productDetail.precioMenudeo || 0),
        precioMayoreo: Number(productDetail.precioMayoreo || 0),
        cantMayoreoDesde: Number(productDetail.cantidadMinimaMayoreo || 0),
        ivaTasa: Number(productDetail.iva ?? 16),
        iepsTasa: Number(productDetail.ieps || 0),
        estatus: productDetail.estatus || 'ACTIVO',
        esPerecedero: productDetail.aplicaCaducidad || false,
        esFraccion: productDetail.fraccion || false,
        aplicaIVA: Number(productDetail.iva ?? 16) > 0,
        claveProdServ: productDetail.claveProdServ || '',
        aplicaLote: productDetail.aplicaLote || false,
        ventaPorPeso: productDetail.ventaPorPeso || false,
        margenMinimo: productDetail.margenMinimo != null ? String(Number(productDetail.margenMinimo)) : '',
      });
    }
  }, [productDetail]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const comunes = {
      codigoBarras: form.codigoBarras || undefined,
      descripcionCorta: form.descripcionCorta,
      descripcionLarga: form.descripcionLarga || undefined,
      categoriaId: form.categoriaId || undefined,
      marcaId: form.marcaId || undefined,
      unidadMedidaId: form.unidadMedidaId || undefined,
      precioCompra: form.precioCompra,
      precioMenudeo: form.precioMenudeo,
      precioMayoreo: form.precioMayoreo,
      cantidadMinimaMayoreo: form.cantMayoreoDesde,
      iva: form.aplicaIVA ? form.ivaTasa : 0,
      ieps: form.iepsTasa,
      aplicaCaducidad: form.esPerecedero,
      fraccion: form.esFraccion,
      aplicaLote: form.aplicaLote,
      ventaPorPeso: form.ventaPorPeso,
      // La clave SAT vacía no pasa la validación de 8 dígitos: si no hay, no se manda.
      claveProdServ: form.claveProdServ || undefined,
      margenMinimo: form.margenMinimo === '' ? null : Number(form.margenMinimo),
    };
    const payload = editingId ? { ...comunes, estatus: form.estatus } : { ...comunes, codigoInterno: form.codigoInterno };
    if (editingId) {
      updateMutation.mutate({ id: editingId, data: payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-2">
          <h1 className="page-title">Catálogo de Productos</h1>
          <ExportButton endpoint="products" filename="productos" />
        </div>
        <div className="flex gap-2">
          <input type="file" accept=".csv" id="csvInput" className="hidden" onChange={async (e) => {
            const file = e.target.files?.[0]; if (!file) return;
            const formData = new FormData(); formData.append('file', file);
            try {
              const { data: r } = await productsApi.importCsv(formData as any);
              toast.success(`${r.created} productos importados`);
              if (r.errors?.length) r.errors.forEach((err: string) => toast.error(err));
              queryClient.invalidateQueries({ queryKey: ['products'] });
            } catch { toast.error('Error al importar CSV'); }
            e.target.value = '';
          }} />
          <button onClick={() => document.getElementById('csvInput')?.click()} className="btn-secondary flex items-center gap-2 text-sm"><Upload className="w-4 h-4" /> Importar CSV</button>
          <button onClick={openCreate} className="btn-primary flex items-center gap-2">
            <Plus className="w-4 h-4" /> Nuevo Producto
          </button>
        </div>
      </div>

      <div className="flex gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input type="text" placeholder="Buscar por código, nombre o código de barras..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="input-field pl-10" />
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50 border-b">
            <tr>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Código</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Código Barras</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Descripción</th>
              <th className="text-left px-4 py-3 text-sm font-medium text-gray-500">Categoría</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">P. Compra</th>
              <th className="text-right px-4 py-3 text-sm font-medium text-gray-500">P. Menudeo</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Estatus</th>
              <th className="text-center px-4 py-3 text-sm font-medium text-gray-500">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={8} className="text-center py-8 text-gray-400">Cargando...</td></tr>
            ) : data?.data?.length === 0 ? (
              <tr><td colSpan={8} className="text-center py-8 text-gray-400">
                <Package className="w-12 h-12 mx-auto mb-2 opacity-30" />
                Sin productos registrados
              </td></tr>
            ) : (
              data?.data?.map((product: any) => (
                <tr key={product.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-mono">{product.codigoInterno}</td>
                  <td className="px-4 py-3 text-sm font-mono text-gray-500">{product.codigoBarras || '-'}</td>
                  <td className="px-4 py-3 text-sm font-medium">
                    <Link to={`/products/${product.id}`} className="text-primary-600 hover:underline">
                      {product.descripcionCorta}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-500">{product.categoria?.nombre}</td>
                  <td className="px-4 py-3 text-sm text-right">${Number(product.precioCompra).toFixed(2)}</td>
                  <td className="px-4 py-3 text-sm text-right font-medium">${Number(product.precioMenudeo).toFixed(2)}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={product.estatus === 'ACTIVO' ? 'badge-success' : 'badge-gray'}>{product.estatus}</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="flex items-center justify-center gap-2">
                      <BarcodeLabel productId={product.id} />
                      <button onClick={() => openEdit(product.id)} className="text-primary-600 hover:text-primary-800" title="Editar">
                        <Edit2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {data && (
        <div className="flex justify-between items-center text-sm text-gray-500">
          <span>Página {data.page} de {data.totalPages} ({data.total} registros)</span>
          <div className="flex gap-2">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="btn-secondary text-sm">Anterior</button>
            <button onClick={() => setPage((p) => p + 1)} disabled={page >= data.totalPages} className="btn-secondary text-sm">Siguiente</button>
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 overflow-y-auto py-8">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl p-6 mx-4">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">{editingId ? 'Editar Producto' : 'Nuevo Producto'}</h2>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Código Interno *</label>
                  <input type="text" className="input-field" required value={form.codigoInterno} onChange={(e) => setForm({ ...form, codigoInterno: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Código Barras</label>
                  <input type="text" className="input-field" value={form.codigoBarras} onChange={(e) => setForm({ ...form, codigoBarras: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Clave prod/serv SAT
                    <span className="text-gray-400 font-normal" title="Catálogo c_ClaveProdServ, 8 dígitos. Requerida para incluir este producto en una Carta Porte."> (8 dígitos, para Carta Porte)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={8}
                    pattern="\d{8}"
                    className="input-field font-mono"
                    placeholder="50202306"
                    value={form.claveProdServ}
                    onChange={(e) => setForm({ ...form, claveProdServ: e.target.value.replace(/\D/g, '') })}
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Descripción Corta *</label>
                  <input type="text" className="input-field" required value={form.descripcionCorta} onChange={(e) => setForm({ ...form, descripcionCorta: e.target.value })} />
                </div>
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Descripción Larga</label>
                  <textarea className="input-field" rows={2} value={form.descripcionLarga} onChange={(e) => setForm({ ...form, descripcionLarga: e.target.value })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Categoría</label>
                  <select className="input-field" value={form.categoriaId} onChange={(e) => setForm({ ...form, categoriaId: e.target.value ? Number(e.target.value) as any : '' })}>
                    <option value="">Seleccionar...</option>
                    {(categories || []).map((c: any) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Marca</label>
                  <select className="input-field" value={form.marcaId} onChange={(e) => setForm({ ...form, marcaId: e.target.value ? Number(e.target.value) as any : '' })}>
                    <option value="">Seleccionar...</option>
                    {(brands || []).map((b: any) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Unidad Medida</label>
                  <select className="input-field" value={form.unidadMedidaId} onChange={(e) => setForm({ ...form, unidadMedidaId: e.target.value ? Number(e.target.value) as any : '' })}>
                    <option value="">Seleccionar...</option>
                    {(units || []).map((u: any) => <option key={u.id} value={u.id}>{u.nombre} ({u.abreviacion})</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Estatus</label>
                  <select className="input-field" value={form.estatus} onChange={(e) => setForm({ ...form, estatus: e.target.value })}>
                    <option value="ACTIVO">Activo</option>
                    <option value="INACTIVO">Inactivo</option>
                  </select>
                </div>
              </div>
              <h3 className="font-semibold pt-2 border-t">Precios e Impuestos</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Precio Compra</label>
                  <input type="number" step="0.01" className="input-field" value={form.precioCompra} onChange={(e) => setForm({ ...form, precioCompra: parseFloat(e.target.value) || 0 })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Precio Menudeo</label>
                  <input type="number" step="0.01" className="input-field" value={form.precioMenudeo} onChange={(e) => setForm({ ...form, precioMenudeo: parseFloat(e.target.value) || 0 })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Precio Mayoreo</label>
                  <input type="number" step="0.01" className="input-field" value={form.precioMayoreo} onChange={(e) => setForm({ ...form, precioMayoreo: parseFloat(e.target.value) || 0 })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Cant. Mayoreo Desde</label>
                  <input type="number" className="input-field" value={form.cantMayoreoDesde} onChange={(e) => setForm({ ...form, cantMayoreoDesde: parseFloat(e.target.value) || 0 })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">IVA Tasa (%)</label>
                  <input type="number" step="0.01" className="input-field" value={form.ivaTasa} onChange={(e) => setForm({ ...form, ivaTasa: parseFloat(e.target.value) || 0 })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="margen-minimo">Margen mínimo (%)</label>
                  <input id="margen-minimo" type="number" step="0.01" min="0" max="99" placeholder="General" className="input-field" value={form.margenMinimo} onChange={(e) => setForm({ ...form, margenMinimo: e.target.value })} />
                  <p className="text-xs text-gray-500 mt-1">Abajo de este margen la caja pide PIN. Vacío usa el general.</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">IEPS Tasa (%)</label>
                  <input type="number" step="0.01" className="input-field" value={form.iepsTasa} onChange={(e) => setForm({ ...form, iepsTasa: parseFloat(e.target.value) || 0 })} />
                </div>
              </div>
              <div className="flex gap-6">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.aplicaIVA} onChange={(e) => setForm({ ...form, aplicaIVA: e.target.checked })} className="rounded border-gray-300" />
                  Aplica IVA
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.esPerecedero} onChange={(e) => setForm({ ...form, esPerecedero: e.target.checked })} className="rounded border-gray-300" />
                  Perecedero
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.esFraccion} onChange={(e) => setForm({ ...form, esFraccion: e.target.checked })} className="rounded border-gray-300" />
                  Es Fracción
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.aplicaLote} onChange={(e) => setForm({ ...form, aplicaLote: e.target.checked })} className="rounded border-gray-300" />
                  Maneja lotes (sale primero el más viejo)
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.ventaPorPeso} onChange={(e) => setForm({ ...form, ventaPorPeso: e.target.checked })} className="rounded border-gray-300" />
                  Se vende por peso (la caja pide los kilos)
                </label>
              </div>
              <div className="flex justify-end gap-3 pt-2 border-t">
                <button type="button" onClick={closeModal} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={createMutation.isPending || updateMutation.isPending}>
                  {createMutation.isPending || updateMutation.isPending ? 'Guardando...' : editingId ? 'Guardar Cambios' : 'Crear Producto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
