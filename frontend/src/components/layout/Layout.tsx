import { Outlet, Navigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { useThemeStore } from '@/stores/themeStore';
import { Suspense, useEffect, useState } from 'react';
import Sidebar from './Sidebar';
import BranchSwitcher from './BranchSwitcher';
import GlobalSearch from '@/components/ui/GlobalSearch';
import AiChatWidget from '@/components/ui/AiChatWidget';
import NotificationBell from './NotificationBell';
import { Menu } from 'lucide-react';

export default function Layout() {
  const { isAuthenticated, isLoading, loadProfile } = useAuthStore();
  const dark = useThemeStore((s) => s.dark);
  const [showSearch, setShowSearch] = useState(false);
  const [menuAbierto, setMenuAbierto] = useState(false);

  useEffect(() => {
    if (isAuthenticated) loadProfile();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setShowSearch(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (isLoading) return <div className="flex items-center justify-center h-screen"><div className="animate-spin w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full" /></div>;

  return (
    <div className="flex min-h-screen bg-gray-50 dark:bg-gray-900">
      <Sidebar abierto={menuAbierto} onCerrar={() => setMenuAbierto(false)} />
      {/* En el celular el menú se esconde: el contenido usa todo el ancho y ☰ lo abre */}
      <main className="md:ml-64 flex-1 min-w-0 p-4 md:p-6">
        <div className="flex justify-end mb-2 items-center gap-3">
          <button onClick={() => setMenuAbierto(true)} aria-label="Abrir menú" className="mr-auto p-2 rounded-lg text-gray-700 hover:bg-gray-200 dark:text-gray-200 dark:hover:bg-gray-800 md:hidden">
            <Menu className="w-6 h-6" />
          </button>
          <NotificationBell />
          <BranchSwitcher />
        </div>
        <Suspense fallback={<div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div></div>}>
          <Outlet />
        </Suspense>
      </main>
      <GlobalSearch open={showSearch} onClose={() => setShowSearch(false)} />
      <AiChatWidget />
    </div>
  );
}
