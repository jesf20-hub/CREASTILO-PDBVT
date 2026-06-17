import { useQuery } from '@tanstack/react-query';
import { sucursalesApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { Building2, ChevronDown } from 'lucide-react';
import { useState } from 'react';

export default function BranchSwitcher() {
  const user = useAuthStore((s) => s.user);
  const [open, setOpen] = useState(false);

  const { data: sucursales } = useQuery({
    queryKey: ['sucursales'],
    queryFn: () => sucursalesApi.list().then((r) => r.data),
    enabled: open,
  });

  const currentName = sucursales?.find((s: any) => s.id === user?.sucursalId)?.nombre || `Sucursal #${user?.sucursalId}`;

  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white">
        <Building2 className="w-4 h-4" /> <span className="hidden sm:inline">{currentName}</span> <ChevronDown className="w-3 h-3" />
      </button>
      {open && (
        <div className="absolute top-full right-0 mt-1 bg-white dark:bg-gray-800 border dark:border-gray-700 rounded-lg shadow-lg py-1 min-w-[180px] z-50">
          {sucursales?.map((s: any) => (
            <button key={s.id} onClick={() => { window.location.reload(); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-700 ${s.id === user?.sucursalId ? 'font-medium text-primary-600' : ''}`}>
              {s.nombre}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
