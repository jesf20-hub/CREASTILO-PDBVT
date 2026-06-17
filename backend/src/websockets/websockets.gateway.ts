import { Injectable } from '@nestjs/common';
import { WebSocketGateway, WebSocketServer, OnGatewayConnection, OnGatewayDisconnect } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
@WebSocketGateway({ cors: { origin: '*', credentials: true }, namespace: '/notifications' })
export class NotificationsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(NotificationsGateway.name);
  @WebSocketServer() server: Server;

  constructor(private prisma: PrismaService) {}

  handleConnection(client: Socket) {
    this.logger.log(`Cliente conectado: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Cliente desconectado: ${client.id}`);
  }

  sendToAll(event: string, data: any) {
    this.server?.emit(event, data);
  }

  notifyNewSale(venta: any) {
    this.server?.emit('new-sale', venta);
  }

  notifyLowStock(producto: string, stock: number) {
    this.server?.emit('low-stock', { producto, stock });
  }

  notifyPaymentReceived(cliente: string, monto: number) {
    this.server?.emit('payment-received', { cliente, monto });
  }
}
