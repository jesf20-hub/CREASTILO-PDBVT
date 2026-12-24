import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Package, Warehouse, ShoppingCart, DollarSign,
  Users, Truck, Receipt, CreditCard, BarChart3, Shield, Settings,
  ClipboardList, Store, ChevronDown, LogOut, User,
  Percent, Gift, Tag, Ruler, Building2, CalendarClock, Database, Key,
  FileSpreadsheet, Undo2, HardDrive, FileText, Target, Bell, Calendar,
  Globe,   PieChart, XCircle, Moon, Sun, UserCircle, ArrowRightLeft, Brain,
  GitBranch, Mail, Scan, Map, ListChecks, ShieldCheck, CalendarCheck, Trash2,
  Landmark, Contact, FileCode2,
  Shuffle, Printer, ScanBarcode, RefreshCw, Bot, PackagePlus, X,
} from 'lucide-react';
import { useState, useMemo, useEffect, useRef } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { useThemeStore } from '@/stores/themeStore';

/** `ficha`: con `exact`, la página de detalle que también lo marca. */
// `permiso` es el que revisa el servidor en esa pantalla: un nombre que no existe la deja sólo
// para ADMIN aunque el rol tenga el permiso (prueba en backend/src/roles/permisos-roles.spec.ts).
type NavLinkItem = { to: string; icon: any; label: string; exact?: boolean; ficha?: RegExp; permiso?: string };
type NavParentItem = { icon: any; label: string; children: NavItem[]; permiso?: string };
type NavItem = NavLinkItem | NavParentItem;

interface Section {
  label: string;
  icon: any;
  items: NavItem[];
}

const sections: Section[] = [
  {
    label: 'POS PDV',
    icon: ShoppingCart,
    items: [
      { to: '/sales', icon: ShoppingCart, label: 'Punto de Venta', exact: true, permiso: 'sales.create' },
      { to: '/cortes', icon: Database, label: 'Cortes de Caja', permiso: 'cortes.read' },
      { to: '/cajas', icon: Store, label: 'Cajas', permiso: 'inventory.read' },
    ],
  },
  {
    label: 'Ventas',
    icon: Receipt,
    items: [
      { to: '/sales/history', icon: Receipt, label: 'Historial Ventas', permiso: 'sales.read' },
      { to: '/cajas/equipo', icon: Printer, label: 'Equipo de la caja', permiso: 'sales.create' },
      { to: '/pedidos', icon: ClipboardList, label: 'Pedidos (Pre-Venta)', permiso: 'sales.read' },
      { to: '/reparto', icon: Truck, label: 'Rutas de reparto', permiso: 'rutas.read' },
      { to: '/visitas', icon: CalendarCheck, label: 'Visitas', permiso: 'visitas.read' },
      { to: '/rutas', icon: Map, label: 'Mapa de clientes', permiso: 'sales.read' },
      { to: '/sales/remisiones', icon: Truck, label: 'Remisiones', permiso: 'sales.read' },
      {
        icon: FileText, label: 'Facturación',
        children: [
          { to: '/sales/facturas', icon: FileText, label: 'Facturas', permiso: 'sales.read' },
          { to: '/sales/facturas', icon: XCircle, label: 'Cancelar factura', permiso: 'sales.cancel' },
        ],
      },
      { to: '/clients', icon: Users, label: 'Clientes', permiso: 'clients.read' },
      {
        icon: DollarSign, label: 'CxC',
        children: [
          { to: '/accounts-receivable', icon: Receipt, label: 'Cuentas', permiso: 'accounts_receivable.read' },
          { to: '/accounts-receivable/aging', icon: BarChart3, label: 'Antigüedad', permiso: 'accounts_receivable.read' },
          { to: '/clients/estado-cuenta', icon: FileSpreadsheet, label: 'Estado de Cuenta', permiso: 'sales.read' },
        ],
      },
      {
        icon: Target, label: 'CRM',
        children: [
          { to: '/crm', icon: Target, label: 'Pipeline', permiso: 'crm.read' },
          { to: '/crm/actividades', icon: Calendar, label: 'Actividades', permiso: 'crm.read' },
          { to: '/crm/recordatorios', icon: Bell, label: 'Recordatorios', permiso: 'crm.read' },
        ],
      },
      { to: '/ecommerce/ordenes', icon: Globe, label: 'E-commerce', permiso: 'ecommerce.read' },
      { to: '/commissions', icon: Percent, label: 'Comisiones', permiso: 'commissions.read' },
      { to: '/catalog/metodos-pago', icon: CreditCard, label: 'Métodos Pago', permiso: 'configuracion.read' },
      { to: '/catalog/motivos', icon: ListChecks, label: 'Motivos', permiso: 'motivos.read' },
    ],
  },
  {
    label: 'Comercialización e Inventarios',
    icon: Package,
    items: [
      {
        icon: Package, label: 'Productos',
        children: [
          { to: '/products', icon: ClipboardList, label: 'Catálogo', exact: true, ficha: /^\/products\/\d+$/, permiso: 'products.read' },
          { to: '/products/resurtido', icon: PackagePlus, label: 'Resurtido', permiso: 'products.read' },
          { to: '/products/prices', icon: DollarSign, label: 'Precios Masivos', permiso: 'products.update' },
          { to: '/products/etiquetas', icon: ScanBarcode, label: 'Etiquetas de anaquel', permiso: 'products.read' },
          { to: '/products/categories', icon: Store, label: 'Categorías', permiso: 'products.read' },
        ],
      },
      { to: '/catalog/brands', icon: Tag, label: 'Marcas', permiso: 'products.read' },
      { to: '/catalog/units', icon: Ruler, label: 'Unidades Medida', permiso: 'products.read' },
      {
        icon: Warehouse, label: 'Inventarios',
        children: [
          { to: '/inventory', icon: ClipboardList, label: 'Existencias', permiso: 'inventory.read' },
          { to: '/inventory/movements', icon: BarChart3, label: 'Movimientos', permiso: 'inventory.read' },
          { to: '/inventory/transfers', icon: ArrowRightLeft, label: 'Traspasos', permiso: 'inventory.transfer' },
          { to: '/inventory/mermas', icon: Trash2, label: 'Mermas', permiso: 'mermas.read' },
          { to: '/inventory/transformaciones', icon: Shuffle, label: 'Transformaciones', permiso: 'transformaciones.read' },
          { to: '/inventory/lotes', icon: CalendarClock, label: 'Lotes/Caducidades', permiso: 'inventory.read' },
        ],
      },
      { to: '/warehouses', icon: Building2, label: 'Almacenes', permiso: 'warehouses.read' },
      { to: '/promotions', icon: Gift, label: 'Promociones', permiso: 'promotions.read' },
      { to: '/precios', icon: Tag, label: 'Listas de precios', permiso: 'precios.read' },
      { to: '/cotizaciones', icon: FileSpreadsheet, label: 'Cotizaciones', permiso: 'cotizaciones.read' },
      { to: '/devoluciones', icon: Undo2, label: 'Devoluciones', permiso: 'devoluciones.read' },
    ],
  },
  {
    label: 'Administración',
    icon: Settings,
    items: [
      {
        icon: Truck, label: 'Compras',
        children: [
          { to: '/purchases/orders', icon: ClipboardList, label: 'Órdenes', permiso: 'purchases.read' },
          { to: '/purchases/receive', icon: Package, label: 'Recepciones', permiso: 'purchases.receive' },
          { to: '/purchases/requisitions', icon: ClipboardList, label: 'Solicitudes', permiso: 'purchases.read' },
          { to: '/providers/ocr', icon: Scan, label: 'OCR Facturas', permiso: 'providers.read' },
        ],
      },
      { to: '/providers', icon: Truck, label: 'Proveedores', permiso: 'providers.read' },
      { to: '/accounts-payable', icon: CreditCard, label: 'CxP', permiso: 'accounts_payable.read' },
      { to: '/bancos', icon: Landmark, label: 'Bancos', permiso: 'bancos.read' },
      { to: '/nomina', icon: Contact, label: 'Nómina', permiso: 'nomina.read' },
      { to: '/presupuestos', icon: PieChart, label: 'Presupuestos', permiso: 'presupuestos.read' },
      { to: '/catalog/sucursales', icon: Building2, label: 'Sucursales', permiso: 'configuracion.read' },
      { to: '/admin/tenants', icon: Building2, label: 'Tenants (SaaS)', permiso: 'tenant.read' },
      { to: '/admin/email', icon: Mail, label: 'Email', permiso: 'notifications.create' },
      { to: '/workflow', icon: GitBranch, label: 'Workflow BPM', permiso: 'workflow.read' },
      { to: '/backup', icon: HardDrive, label: 'Backup', permiso: 'backup.read' },
      { to: '/carta-porte', icon: FileText, label: 'Carta Porte', permiso: 'carta-porte.read' },
      {
        icon: FileSpreadsheet, label: 'Contabilidad',
        children: [
          { to: '/contable/cuentas', icon: FileSpreadsheet, label: 'Cuentas', permiso: 'contable.read' },
          { to: '/contable/polizas', icon: FileText, label: 'Polizas', permiso: 'contable.read' },
          { to: '/contable/balanza', icon: BarChart3, label: 'Balanza', permiso: 'contable.read' },
          { to: '/contable/electronica', icon: FileCode2, label: 'Contabilidad electrónica', permiso: 'contable.read' },
        ],
      },
    ],
  },
  {
    label: 'Reportería (Dirección)',
    icon: BarChart3,
    items: [
      { to: '/', icon: LayoutDashboard, label: 'Dashboard', exact: true, permiso: 'dashboard.read' },
      { to: '/dashboard/executive', icon: PieChart, label: 'Dashboard BI', permiso: 'dashboard.read' },
      { to: '/dashboard/predictive', icon: Brain, label: 'Tendencias y Proyecciones', permiso: 'dashboard.read' },
      { to: '/reports', icon: BarChart3, label: 'Reportes', permiso: 'reports.read' },
      { to: '/reports/financial', icon: FileSpreadsheet, label: 'Reportes Financieros', permiso: 'reports.read' },
      { to: '/audit', icon: Shield, label: 'Auditoría', permiso: 'audit.read' },
      { to: '/autorizaciones', icon: ShieldCheck, label: 'Autorizaciones', permiso: 'autorizaciones.read' },
      { to: '/cfdi', icon: FileText, label: 'CFDI 4.0', permiso: 'cfdi.read' },
      { to: '/agentes', icon: Bot, label: 'Agentes', permiso: 'agentes.read' },
    ],
  },
  {
    label: 'Seguridad y Configuración',
    icon: Key,
    items: [
      { to: '/users', icon: User, label: 'Usuarios', permiso: 'users.read' },
      { to: '/roles', icon: Key, label: 'Roles y Permisos', permiso: 'roles.read' },
      { to: '/configuracion', icon: Settings, label: 'Configuración', permiso: 'configuracion.read', exact: true },
      { to: '/configuracion/sincronizacion', icon: RefreshCw, label: 'Sincronización', permiso: 'configuracion.read' },
      { to: '/seguridad', icon: Shield, label: 'Seguridad (2FA)', permiso: 'configuracion.read' },
      { to: '/profile', icon: UserCircle, label: 'Mi Perfil', permiso: undefined },
    ],
  },
];

export function hasPermiso(user: any, permiso: string): boolean {
  if (!user) return false;
  const isAdmin = user.roles?.some((r: any) => r.nombre?.toLowerCase() === 'admin' || r.nombre?.toLowerCase() === 'administrador' || r.nivel <= 1);
  if (isAdmin) return true;
  const permisosNombres: string[] = [];
  if (user.permisos) {
    user.permisos.forEach((p: any) => permisosNombres.push(p.nombre || p));
  }
  if (user.roles) {
    user.roles.forEach((r: any) => {
      r.permisos?.forEach((rp: any) => {
        const p = rp.permiso || rp;
        permisosNombres.push(p.nombre || p);
      });
    });
  }
  return permisosNombres.includes(permiso);
}

function itemVisible(user: any, item: NavItem): boolean {
  if (!user) return false;

  if (isParent(item)) {
    return item.children.some((child) => itemVisible(user, child));
  }

  if (!item.permiso) return true;
  return hasPermiso(user, item.permiso);
}

function filterItems(user: any, items: NavItem[]): NavItem[] {
  if (!user) return [];
  return items.filter((item) => itemVisible(user, item));
}

function isParent(item: NavItem): item is NavParentItem {
  return 'children' in item;
}

/** La primera pantalla del menú que el usuario puede abrir (sin el tablero ni Mi Perfil). */
export function primeraPantalla(user: any): string | null {
  const buscar = (items: NavItem[]): string | null => {
    for (const item of filterItems(user, items)) {
      const ruta = isParent(item) ? buscar(item.children) : item.permiso && item.to !== '/' ? item.to : null;
      if (ruta) return ruta;
    }
    return null;
  };
  for (const section of sections) {
    const ruta = buscar(section.items);
    if (ruta) return ruta;
  }
  return null;
}

function NavItemRenderer({ item, depth = 0, user }: { item: NavItem; depth?: number; user: any }) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const { pathname } = useLocation();
  const toggle = (label: string) => setExpanded((p) => ({ ...p, [label]: !p[label] }));

  if (isParent(item)) {
    const visibleChildren = filterItems(user, item.children);
    if (visibleChildren.length === 0) return null;

    const isOpen = expanded[item.label];
    return (
      <div>
        <button
          onClick={() => toggle(item.label)}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-gray-300 hover:bg-sidebar-hover transition-colors ${depth > 0 ? 'ml-4' : ''}`}
        >
          <item.icon className="w-5 h-5 flex-shrink-0" />
          <span className="truncate">{item.label}</span>
          <ChevronDown className={`w-4 h-4 ml-auto flex-shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </button>
        {isOpen && (
          <div className="space-y-1 mt-1">
            {visibleChildren.map((child) => {
              const childKey = 'to' in child ? child.to : child.label;
              return <NavItemRenderer key={childKey} item={child} depth={depth + 1} user={user} />;
            })}
          </div>
        )}
      </div>
    );
  }

  const linkItem = item as NavLinkItem;
  if (linkItem.permiso && user && !hasPermiso(user, linkItem.permiso)) return null;

  return (
    <NavLink
      to={linkItem.to}
      end={linkItem.exact}
      className={({ isActive }) =>
        `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${depth > 0 ? 'ml-8' : ''} ${
          isActive || linkItem.ficha?.test(pathname) ? 'bg-primary-600 text-white' : 'text-gray-400 hover:bg-sidebar-hover'
        }`
      }
    >
      <item.icon className="w-4 h-4 flex-shrink-0" />
      <span className="truncate">{item.label}</span>
    </NavLink>
  );
}

/**
 * En pantallas chicas el menú se esconde y se abre encima del contenido (abierto/onCerrar los
 * maneja Layout); desde md se queda fijo a la izquierda como antes.
 */
export default function Sidebar({ abierto = false, onCerrar }: { abierto?: boolean; onCerrar?: () => void } = {}) {
  const { pathname } = useLocation();
  const rutaAnterior = useRef(pathname);
  // Al elegir una pantalla, o con Esc, se cierra.
  useEffect(() => {
    if (rutaAnterior.current !== pathname) onCerrar?.();
    rutaAnterior.current = pathname;
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar?.(); };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [abierto, onCerrar]);
  const { user, logout } = useAuthStore();
  const { dark, toggle } = useThemeStore();
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});

  const toggleSection = (label: string) => setOpenSections((p) => ({ ...p, [label]: !p[label] }));

  const visibleSections = useMemo(() => {
    const isAdmin = user?.roles?.some((r: any) => r.nombre?.toLowerCase() === 'admin' || r.nombre?.toLowerCase() === 'administrador' || r.nivel <= 1);
    if (isAdmin) return sections;
    return sections.map((section) => ({
      ...section,
      items: filterItems(user, section.items),
    }));
  }, [user]);

  return (
    <>
    {abierto && <div data-testid="fondo-menu" onClick={onCerrar} className="fixed inset-0 z-20 bg-black/50 md:hidden" aria-hidden="true" />}
    <aside className={`w-64 bg-sidebar text-white flex flex-col h-screen fixed left-0 top-0 z-30 transition-transform md:translate-x-0 ${abierto ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="p-4 border-b border-gray-700 flex items-center">
        <h1 className="text-lg font-bold flex items-center gap-2">
          <Package className="w-6 h-6 text-primary-400" />
          ERP Abarrotes
        </h1>
        <button onClick={onCerrar} aria-label="Cerrar menú" className="ml-auto p-1 rounded text-gray-300 hover:bg-sidebar-hover md:hidden">
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Menú principal" className="flex-1 overflow-y-auto p-2 space-y-1">
        {visibleSections.map((section) => {
          if (section.items.length === 0) return null;
          const isOpen = openSections[section.label];
          return (
            <div key={section.label}>
              <button
                onClick={() => toggleSection(section.label)}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold text-gray-200 hover:bg-sidebar-hover transition-colors uppercase tracking-wider"
              >
                <section.icon className="w-5 h-5" />
                <span className="truncate">{section.label}</span>
                <ChevronDown className={`w-4 h-4 ml-auto transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="ml-1 pl-2 border-l border-gray-700 space-y-1 mt-1 mb-2">
                  {section.items.map((item) => {
                    const itemKey = 'to' in item ? (item as NavLinkItem).to : item.label;
                    return <NavItemRenderer key={itemKey} item={item} user={user} />;
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="p-4 border-t border-gray-700">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-8 h-8 bg-primary-600 rounded-full flex items-center justify-center text-sm font-bold">
            {user?.nombre?.charAt(0)}
          </div>
          <div className="text-sm min-w-0">
            <p className="font-medium truncate">{user?.nombre} {user?.apellidos}</p>
            <p className="text-xs text-gray-400 truncate">{user?.roles?.[0]?.nombre}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button
            onClick={toggle}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2 text-sm text-gray-400 hover:text-white hover:bg-sidebar-hover rounded-lg transition-colors"
            title={dark ? 'Modo claro' : 'Modo oscuro'}
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            onClick={logout}
            className="flex items-center justify-center gap-2 px-3 py-2 text-sm text-gray-400 hover:text-white hover:bg-red-600/20 rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
    </>
  );
}
