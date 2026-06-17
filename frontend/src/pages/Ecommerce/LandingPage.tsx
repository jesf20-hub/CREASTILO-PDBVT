import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { productsApi } from '@/services/api';
import {
  ShoppingCart, Search, Package, Store, Menu, X, ChevronRight,
  Star, Heart, Truck, ShieldCheck, RefreshCw, Tag,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';

interface ProductoPublico {
  id: number;
  codigoInterno: string;
  descripcionCorta: string;
  descripcionLarga?: string;
  precioMenudeo: number;
  precioMayoreo: number;
  imagenUrl?: string;
  categoria?: { id: number; nombre: string };
  marca?: { id: number; nombre: string };
}

interface CartItem {
  producto: ProductoPublico;
  cantidad: number;
}

const CATEGORIAS_MOCK = [
  { id: 1, nombre: 'Abarrotes', icon: '🥫', color: 'bg-amber-100 text-amber-700' },
  { id: 2, nombre: 'Lácteos', icon: '🥛', color: 'bg-blue-100 text-blue-700' },
  { id: 3, nombre: 'Bebidas', icon: '🥤', color: 'bg-emerald-100 text-emerald-700' },
  { id: 4, nombre: 'Botanas', icon: '🍿', color: 'bg-orange-100 text-orange-700' },
  { id: 5, nombre: 'Limpieza', icon: '🧹', color: 'bg-purple-100 text-purple-700' },
  { id: 6, nombre: 'Dulcería', icon: '🍬', color: 'bg-pink-100 text-pink-700' },
];

const BENEFITS = [
  { icon: Truck, title: 'Entrega Rápida', desc: 'Envíos a todo México' },
  { icon: ShieldCheck, title: 'Calidad Garantizada', desc: 'Productos frescos y de calidad' },
  { icon: RefreshCw, title: 'Pedidos al Mayoreo', desc: 'Precios especiales por volumen' },
  { icon: Tag, title: 'Mejores Precios', desc: 'Compra directo con nosotros' },
];

function StarRating({ rating }: { rating: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((s) => (
        <Star key={s} className={`w-3 h-3 ${s <= rating ? 'text-yellow-400 fill-yellow-400' : 'text-gray-300'}`} />
      ))}
    </div>
  );
}

export default function LandingPage() {
  const [search, setSearch] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);

  const { data: productsRaw, isLoading } = useQuery({
    queryKey: ['public-products'],
    queryFn: () => productsApi.list({ limit: 100, estatus: 'ACTIVO' }).then((r) => r.data),
  });

  const productos: ProductoPublico[] = useMemo(() => {
    const raw = (productsRaw as any)?.data || productsRaw || [];
    return Array.isArray(raw) ? raw : [];
  }, [productsRaw]);

  const productosFiltrados = useMemo(() => {
    if (!search.trim()) return productos;
    const q = search.toLowerCase();
    return productos.filter(
      (p) =>
        p.descripcionCorta?.toLowerCase().includes(q) ||
        p.codigoInterno?.toLowerCase().includes(q) ||
        p.categoria?.nombre?.toLowerCase().includes(q) ||
        p.marca?.nombre?.toLowerCase().includes(q)
    );
  }, [productos, search]);

  const addToCart = (p: ProductoPublico) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.producto.id === p.id);
      if (existing) {
        return prev.map((item) =>
          item.producto.id === p.id ? { ...item, cantidad: item.cantidad + 1 } : item
        );
      }
      return [...prev, { producto: p, cantidad: 1 }];
    });
    toast.success(`${p.descripcionCorta} agregado al carrito`);
  };

  const removeFromCart = (id: number) => {
    setCart((prev) => prev.filter((item) => item.producto.id !== id));
  };

  const cartTotal = cart.reduce((sum, item) => sum + item.producto.precioMenudeo * item.cantidad, 0);
  const cartCount = cart.reduce((sum, item) => sum + item.cantidad, 0);

  const featuredProducts = productos.slice(0, 8);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Navbar */}
      <header className="bg-white dark:bg-gray-800 shadow-sm sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <button
                className="lg:hidden text-gray-600 dark:text-gray-300"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
              <Link to="/tienda" className="flex items-center gap-2">
                <div className="w-8 h-8 bg-primary-600 rounded-lg flex items-center justify-center">
                  <Store className="w-5 h-5 text-white" />
                </div>
                <span className="text-lg font-bold text-gray-900 dark:text-white hidden sm:block">AbarrotesMX</span>
              </Link>
            </div>

            <nav className="hidden lg:flex items-center gap-6">
              <a href="#inicio" className="text-sm text-gray-600 dark:text-gray-300 hover:text-primary-600 transition-colors">Inicio</a>
              <a href="#productos" className="text-sm text-gray-600 dark:text-gray-300 hover:text-primary-600 transition-colors">Productos</a>
              <a href="#categorias" className="text-sm text-gray-600 dark:text-gray-300 hover:text-primary-600 transition-colors">Categorías</a>
              <Link to="/login" className="text-sm text-primary-600 font-medium hover:text-primary-800 transition-colors">Iniciar Sesión</Link>
            </nav>

            <div className="flex items-center gap-3">
              <div className="relative">
                <button
                  onClick={() => setCartOpen(!cartOpen)}
                  className="relative p-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
                >
                  <ShoppingCart className="w-5 h-5" />
                  {cartCount > 0 && (
                    <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white text-xs rounded-full flex items-center justify-center font-bold">
                      {cartCount}
                    </span>
                  )}
                </button>

                {cartOpen && (
                  <div className="absolute right-0 top-12 w-80 bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-200 dark:border-gray-700 p-4 z-50">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="font-semibold text-gray-900 dark:text-white">Carrito</h3>
                      <button onClick={() => setCartOpen(false)} className="text-gray-400 hover:text-gray-600">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    {cart.length === 0 ? (
                      <p className="text-sm text-gray-400 text-center py-6">Tu carrito esta vacio</p>
                    ) : (
                      <>
                        <div className="space-y-3 max-h-64 overflow-y-auto">
                          {cart.map((item) => (
                            <div key={item.producto.id} className="flex items-center gap-3">
                              <div className="w-10 h-10 bg-gray-100 dark:bg-gray-700 rounded-lg flex items-center justify-center flex-shrink-0">
                                <Package className="w-5 h-5 text-gray-400" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium truncate">{item.producto.descripcionCorta}</p>
                                <p className="text-xs text-gray-400">
                                  {item.cantidad} x ${item.producto.precioMenudeo.toFixed(2)}
                                </p>
                              </div>
                              <button
                                onClick={() => removeFromCart(item.producto.id)}
                                className="text-gray-400 hover:text-red-500 text-xs"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                        <div className="border-t dark:border-gray-700 mt-3 pt-3">
                          <div className="flex justify-between font-semibold text-sm mb-3">
                            <span className="text-gray-600 dark:text-gray-300">Total</span>
                            <span className="text-gray-900 dark:text-white">${cartTotal.toFixed(2)}</span>
                          </div>
                          <button
                            onClick={() => toast.success('Funcionalidad de checkout en desarrollo')}
                            className="btn-primary w-full text-sm"
                          >
                            Proceder al Pago
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              <Link
                to="/login"
                className="hidden sm:block bg-primary-600 hover:bg-primary-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
              >
                Iniciar Sesión
              </Link>
            </div>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden border-t dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-3 space-y-2">
            <a href="#inicio" onClick={() => setMobileMenuOpen(false)} className="block text-sm text-gray-600 dark:text-gray-300 py-1.5">Inicio</a>
            <a href="#productos" onClick={() => setMobileMenuOpen(false)} className="block text-sm text-gray-600 dark:text-gray-300 py-1.5">Productos</a>
            <a href="#categorias" onClick={() => setMobileMenuOpen(false)} className="block text-sm text-gray-600 dark:text-gray-300 py-1.5">Categorías</a>
            <Link to="/login" onClick={() => setMobileMenuOpen(false)} className="block text-sm text-primary-600 font-medium py-1.5">Iniciar Sesión</Link>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section id="inicio" className="relative bg-gradient-to-br from-primary-900 via-primary-800 to-primary-600 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-20 sm:py-28">
          <div className="text-center max-w-3xl mx-auto">
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight mb-6">
              Abarrotes al Mayoreo
              <span className="block text-primary-200 text-2xl sm:text-3xl mt-2 font-semibold">Calidad y Precio para tu Negocio</span>
            </h1>
            <p className="text-lg text-primary-100 mb-8 max-w-xl mx-auto">
              Encuentra los mejores productos para tu tienda. Precios de mayoreo, entregas rápidas y atención personalizada.
            </p>

            <div className="max-w-xl mx-auto relative">
              <Search className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Buscar productos, categorías..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-12 pr-4 py-4 rounded-xl bg-white text-gray-900 placeholder-gray-400 shadow-lg focus:ring-4 focus:ring-primary-300 outline-none text-base"
              />
            </div>

            <div className="flex justify-center gap-4 mt-8 flex-wrap">
              <a href="#productos" className="bg-white text-primary-700 px-6 py-3 rounded-xl font-semibold hover:bg-primary-50 transition-colors shadow-lg">
                Ver Productos
              </a>
              <Link to="/login" className="border-2 border-white text-white px-6 py-3 rounded-xl font-semibold hover:bg-white/10 transition-colors">
                Iniciar Sesión
              </Link>
            </div>
          </div>
        </div>
        <div className="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-gray-50 dark:from-gray-900 to-transparent" />
      </section>

      {/* Benefits */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 -mt-8 relative z-10">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {BENEFITS.map((b) => (
            <div key={b.title} className="bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm border border-gray-200 dark:border-gray-700 text-center">
              <div className="w-10 h-10 bg-primary-100 dark:bg-primary-900/30 rounded-full flex items-center justify-center mx-auto mb-3">
                <b.icon className="w-5 h-5 text-primary-600" />
              </div>
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{b.title}</h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{b.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Categories */}
      <section id="categorias" className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="text-center mb-10">
          <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white">Categorías</h2>
          <p className="text-gray-500 dark:text-gray-400 mt-2">Explora nuestra amplia variedad de productos</p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
          {CATEGORIAS_MOCK.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSearch(cat.nombre)}
              className="flex flex-col items-center gap-2 p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 hover:shadow-md hover:border-primary-300 dark:hover:border-primary-600 transition-all"
            >
              <span className="text-3xl">{cat.icon}</span>
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{cat.nombre}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Featured Products */}
      <section id="productos" className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="flex justify-between items-center mb-10">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white">
              {search ? `Resultados para "${search}"` : 'Productos Destacados'}
            </h2>
            <p className="text-gray-500 dark:text-gray-400 mt-1">
              {isLoading ? 'Cargando...' : `${productosFiltrados.length} productos`}
            </p>
          </div>
          {search && (
            <button onClick={() => setSearch('')} className="text-sm text-primary-600 hover:text-primary-800 font-medium">
              Limpiar búsqueda
            </button>
          )}
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <div key={n} className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 animate-pulse">
                <div className="w-full h-40 bg-gray-200 dark:bg-gray-700 rounded-lg mb-3" />
                <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4 mb-2" />
                <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/2" />
              </div>
            ))}
          </div>
        ) : productosFiltrados.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <Package className="w-16 h-16 mx-auto mb-4 opacity-30" />
            <p className="text-lg">No se encontraron productos</p>
            <p className="text-sm mt-1">Intenta con otra busqueda</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
            {productosFiltrados.map((producto) => (
              <div
                key={producto.id}
                className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden hover:shadow-lg hover:border-primary-200 dark:hover:border-primary-700 transition-all group"
              >
                <div className="relative h-48 bg-gradient-to-br from-gray-100 to-gray-200 dark:from-gray-700 dark:to-gray-600 flex items-center justify-center overflow-hidden">
                  {producto.imagenUrl ? (
                    <img src={producto.imagenUrl} alt={producto.descripcionCorta} className="w-full h-full object-cover" />
                  ) : (
                    <Package className="w-16 h-16 text-gray-400 group-hover:scale-110 transition-transform" />
                  )}
                  <button
                    onClick={(e) => { e.stopPropagation(); /* wishlist */ }}
                    className="absolute top-3 right-3 w-8 h-8 bg-white/80 dark:bg-gray-800/80 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Heart className="w-4 h-4 text-gray-500" />
                  </button>
                </div>
                <div className="p-4">
                  {producto.categoria && (
                    <span className="text-xs text-primary-600 dark:text-primary-400 font-medium">
                      {producto.categoria.nombre}
                    </span>
                  )}
                  <h3 className="font-semibold text-gray-900 dark:text-white mt-1 line-clamp-2 text-sm min-h-[2.5rem]">
                    {producto.descripcionCorta}
                  </h3>
                  <div className="mt-1 mb-3">
                    <StarRating rating={4} />
                  </div>
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="text-lg font-bold text-gray-900 dark:text-white">
                        ${producto.precioMenudeo.toFixed(2)}
                      </p>
                      {producto.precioMayoreo > 0 && producto.precioMayoreo !== producto.precioMenudeo && (
                        <p className="text-xs text-gray-400">
                          Mayoreo: ${producto.precioMayoreo.toFixed(2)}
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => addToCart(producto)}
                      className="flex items-center gap-1.5 bg-primary-600 hover:bg-primary-700 text-white px-3 py-2 rounded-lg text-sm font-medium transition-colors"
                    >
                      <ShoppingCart className="w-4 h-4" />
                      Agregar
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* CTA */}
      <section className="bg-primary-600 dark:bg-primary-800 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 text-center">
          <h2 className="text-2xl sm:text-3xl font-bold mb-4">¿Listo para comprar al mejor precio?</h2>
          <p className="text-primary-100 mb-8 max-w-lg mx-auto">
            Regístrate o inicia sesión para acceder a precios de mayoreo, historial de pedidos y más beneficios.
          </p>
          <div className="flex justify-center gap-4 flex-wrap">
            <Link to="/login" className="bg-white text-primary-700 px-8 py-3 rounded-xl font-semibold hover:bg-primary-50 transition-colors shadow-lg">
              Iniciar Sesión
            </Link>
            <Link to="/login" className="border-2 border-white text-white px-8 py-3 rounded-xl font-semibold hover:bg-white/10 transition-colors">
              Registrarse
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-gray-800 dark:bg-gray-950 text-gray-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Store className="w-6 h-6 text-primary-400" />
                <span className="text-lg font-bold text-white">AbarrotesMX</span>
              </div>
              <p className="text-sm">Tu distribuidor de abarrotes de confianza. Calidad, precio y servicio para tu negocio.</p>
            </div>
            <div>
              <h4 className="text-white font-semibold mb-3">Enlaces</h4>
              <div className="space-y-2 text-sm">
                <p><a href="#inicio" className="hover:text-white transition-colors">Inicio</a></p>
                <p><a href="#productos" className="hover:text-white transition-colors">Productos</a></p>
                <p><a href="#categorias" className="hover:text-white transition-colors">Categorías</a></p>
                <p><Link to="/login" className="hover:text-white transition-colors">Iniciar Sesión</Link></p>
              </div>
            </div>
            <div>
              <h4 className="text-white font-semibold mb-3">Contacto</h4>
              <div className="space-y-2 text-sm">
                <p>contacto@abarrotesmx.com</p>
                <p>+52 (555) 123-4567</p>
                <p>Ciudad de México, México</p>
              </div>
            </div>
          </div>
          <div className="border-t border-gray-700 mt-8 pt-6 text-center text-sm">
            <p>&copy; {new Date().getFullYear()} AbarrotesMX. Todos los derechos reservados.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
