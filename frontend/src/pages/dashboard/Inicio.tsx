import { Navigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { hasPermiso, primeraPantalla } from '@/components/layout/Sidebar';
import DashboardPage from './DashboardPage';

/**
 * Pantalla de inicio de cada quien, en orden: el primer permiso que tenga decide. Sin
 * dashboard.read, el tablero salía en ceros porque sus consultas daban 403.
 */
const INICIO_POR_PERMISO: [string, string][] = [
  ['sales.create', '/sales'],
  ['inventory.read', '/inventory'],
  ['purchases.read', '/purchases/orders'],
  ['contable.read', '/contable/polizas'],
  ['accounts_receivable.read', '/accounts-receivable'],
  ['sales.read', '/sales/history'],
];

/** El login trae los roles sin permisos; llegan después con /auth/profile. */
function permisosCargados(user: any): boolean {
  return hasPermiso(user, 'dashboard.read') || (user.roles ?? []).every((r: any) => Array.isArray(r.permisos));
}

export default function Inicio() {
  const user = useAuthStore((s) => s.user);
  if (!user || !permisosCargados(user)) {
    return (
      <div role="status" aria-label="Cargando" className="flex justify-center py-20">
        <div className="animate-spin w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full" />
      </div>
    );
  }
  if (hasPermiso(user, 'dashboard.read')) return <DashboardPage />;
  const ruta = INICIO_POR_PERMISO.find(([permiso]) => hasPermiso(user, permiso))?.[1] ?? primeraPantalla(user) ?? '/profile';
  return <Navigate to={ruta} replace />;
}
