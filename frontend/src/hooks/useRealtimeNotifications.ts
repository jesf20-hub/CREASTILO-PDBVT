import { useEffect } from 'react';
import { io, Socket } from 'socket.io-client';
import toast from 'react-hot-toast';
import { useQueryClient } from '@tanstack/react-query';
import { ORIGEN_SERVIDOR } from '@/services/api';

let notificationStore: any[] = [];

let socket: Socket | null = null;

export function getNotifications(): Promise<any[]> {
  return Promise.resolve(notificationStore);
}

export function connectSocket(token: string) {
  if (socket?.connected) return socket;
  // Antes era http://localhost:3000 fijo: en otra computadora de la red nunca llegaban.
  socket = io(`${ORIGEN_SERVIDOR}/notifications`, {
    auth: { token },
    transports: ['websocket', 'polling'],
  });
  return socket;
}

export function useRealtimeNotifications() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    if (!token) return;

    const s = connectSocket(token);

    s.on('new-sale', (data: any) => {
      notificationStore.unshift({ mensaje: `Venta ${data.folio} - $${data.total}`, fecha: new Date().toISOString(), tipo: 'venta' });
      if (notificationStore.length > 50) notificationStore.pop();
      toast.success(`Venta: ${data.folio} - $${data.total}`, { duration: 5000 });
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    });

    s.on('low-stock', (data: any) => {
      toast(`${data.producto}: ${data.stock} unidades`, { icon: '⚠️', duration: 8000 });
    });

    s.on('payment-received', (data: any) => {
      toast.success(`Pago recibido: $${data.monto} de ${data.cliente}`);
      queryClient.invalidateQueries({ queryKey: ['cxc'] });
    });

    return () => { s.off('new-sale'); s.off('low-stock'); s.off('payment-received'); };
  }, []);
}
