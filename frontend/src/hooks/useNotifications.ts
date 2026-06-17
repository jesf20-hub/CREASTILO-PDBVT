import { useEffect } from 'react';
import { connectSocket, disconnectSocket, getSocket } from '@/services/socket';
import toast from 'react-hot-toast';
import { useRealtimeNotifications } from './useRealtimeNotifications';

export function useNotifications() {
  useRealtimeNotifications();

  useEffect(() => {
    connectSocket();
    const socket = getSocket();

    socket.on('stock-bajo', (data: { producto: string; existencia: number }) => {
      toast.error(`Stock bajo: ${data.producto} (${data.existencia})`, { duration: 5000 });
    });

    socket.on('nueva-venta', (data: { folio: string; total: number }) => {
      toast.success(`Nueva venta: ${data.folio} - $${data.total}`, { duration: 4000 });
    });

    socket.on('alerta', (data: { message: string }) => {
      toast(data.message, { icon: '🔔', duration: 5000 });
    });

    return () => {
      socket.off('stock-bajo');
      socket.off('nueva-venta');
      socket.off('alerta');
      disconnectSocket();
    };
  }, []);
}
