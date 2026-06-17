import { useState, useEffect } from 'react';
import { Bell, X } from 'lucide-react';
import { useRealtimeNotifications, getNotifications } from '@/hooks/useRealtimeNotifications';

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [notifs, setNotifs] = useState<any[]>([]);

  useRealtimeNotifications();

  useEffect(() => {
    getNotifications().then(setNotifs);
    const interval = setInterval(() => getNotifications().then(setNotifs), 30000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="relative p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">
        <Bell className="w-5 h-5 text-gray-600 dark:text-gray-300" />
        {notifs.length > 0 && (
          <span className="absolute -top-0.5 -right-0.5 bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center font-bold">
            {notifs.length > 9 ? '9+' : notifs.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-10 w-80 bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700 z-50">
          <div className="flex justify-between items-center p-4 border-b border-gray-100 dark:border-gray-700">
            <h3 className="font-semibold text-sm">Notificaciones</h3>
            <button onClick={() => setOpen(false)}><X className="w-4 h-4" /></button>
          </div>
          <div className="max-h-80 overflow-y-auto">
            {notifs.length === 0 ? (
              <p className="text-center py-8 text-gray-400 text-sm">Sin notificaciones</p>
            ) : notifs.map((n, i) => (
              <div key={i} className="p-3 border-b border-gray-50 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700 cursor-pointer">
                <p className="text-sm font-medium">{n.mensaje}</p>
                <p className="text-xs text-gray-400 mt-1">{new Date(n.fecha || Date.now()).toLocaleString('es-MX')}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
