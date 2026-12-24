import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PurchasesService } from './purchases.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantScopeService } from '../common/services/tenant-scope.service';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ReceiveItemDto, ReceivePurchaseDto } from './dto/purchase.dto';

// Regresión: `cuentaPagar.create` usaba `recepcion.id` como facturaProveedorId en
// vez del id de la FacturaProveedor recién creada (nunca se capturaba en variable)
// — apuntaba a la tabla equivocada. Ver docs/vault/Decisiones/ADR-007.
describe('PurchasesService.receive — factura y CxP correctas', () => {
  let service: PurchasesService;

  const orden = {
    id: 1,
    proveedorId: 5,
    sucursalId: 3,
    almacenDestinoId: 7,
    folio: 'OC-001',
    estatus: 'APROBADA',
    detalles: [{ id: 100, productoId: 501, cantidadOrdenada: 10, cantidadRecibida: 0 }],
  };

  const dto = {
    ordenCompraId: 1,
    facturaProveedor: 'FAC-100',
    facturaFecha: new Date(),
    facturaMonto: 116,
    items: [{ productoId: 501, cantidadRecibida: 10, cantidadAceptada: 10, cantidadRechazada: 0, costoUnitario: 10 }],
  };

  let tx: any;
  let prisma: any;

  beforeEach(async () => {
    orden.detalles = [{ id: 100, productoId: 501, cantidadOrdenada: 10, cantidadRecibida: 0 }] as any;
    tx = {
      productoLote: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn(async () => ({ id: 77 })) },
      movimientoInventario: { create: jest.fn() },
      inventario: { upsert: jest.fn() },
      productoProveedor: { upsert: jest.fn() },
      ordenCompraDetalle: { update: jest.fn() },
      ordenCompra: { update: jest.fn() },
      recepcionCompra: { create: jest.fn().mockResolvedValue({ id: 999, subtotal: 100, iva: 16, total: 116 }) },
      facturaProveedor: { create: jest.fn().mockResolvedValue({ id: 555 }) }, // id distinto al de recepcion (999) a propósito
      cuentaPagar: { create: jest.fn() },
    };

    const mockPrisma = {
      ordenCompra: {
        findUnique: jest.fn().mockResolvedValue(orden), findFirst: jest.fn().mockResolvedValue(null), create: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0),
      },
      recepcionCompra: { findFirst: jest.fn().mockResolvedValue(null) }, // usado por generateFolio()
      $transaction: jest.fn((cb: any) => cb(tx)),
    };

    prisma = mockPrisma;
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PurchasesService,
        TenantScopeService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<PurchasesService>(PurchasesService);
  });

  it('usa el id de la FacturaProveedor recién creada, no el de la recepción', async () => {
    await service.receive(dto as any, 42);

    expect(tx.cuentaPagar.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ facturaProveedorId: 555 }) }),
    );
  });

  it('recibir un lote que ya existe lo suma con la caducidad más próxima y costo promedio (ADR-016)', async () => {
    // Antes tronaba por el único (producto, almacén, número de lote).
    tx.productoLote.findUnique.mockResolvedValue({ id: 77, cantidadActual: 10, costoUnitario: 8, fechaCaducidad: new Date('2027-01-10') });
    const items = [{ ...dto.items[0], costoUnitario: 12, loteNumero: 'L1', loteFechaCaducidad: new Date('2027-01-05') }];
    await service.receive({ ...dto, items } as any, 42);
    const { where, update } = tx.productoLote.upsert.mock.calls[0][0];
    expect(where).toEqual({ productoId_almacenId_numeroLote: { productoId: 501, almacenId: 7, numeroLote: 'L1' } });
    expect(update).toEqual({
      cantidadActual: { increment: 10 }, cantidadInicial: { increment: 10 }, costoUnitario: 10,
      fechaCaducidad: new Date('2027-01-05'), estatus: 'DISPONIBLE',
    });
    expect(tx.movimientoInventario.create.mock.calls[0][0].data.loteId).toBe(77);
  });

  it('si no se aceptó nada, no crea un lote vacío (ADR-016)', async () => {
    const items = [{ ...dto.items[0], cantidadAceptada: 0, cantidadRechazada: 10, loteNumero: 'L1' }];
    await service.receive({ ...dto, items } as any, 42);
    expect(tx.productoLote.upsert).not.toHaveBeenCalled();
  });

  it('usa la tasa de IVA del renglón de la orden: 0 en exentos, 16 en los demás', async () => {
    orden.detalles = [
      { id: 100, productoId: 501, cantidadOrdenada: 10, cantidadRecibida: 0, iva: 0 },
      { id: 101, productoId: 502, cantidadOrdenada: 10, cantidadRecibida: 0, iva: 16 },
    ] as any;
    const items = [dto.items[0], { ...dto.items[0], productoId: 502 }];
    await service.receive({ ...dto, items } as any, 42);

    const data = tx.recepcionCompra.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ subtotal: 200, iva: 16, total: 216 });
    expect(data.detalles.create[0]).toMatchObject({ productoId: 501, subtotal: 100, iva: 0, total: 100 });
    expect(data.detalles.create[1]).toMatchObject({ productoId: 502, subtotal: 100, iva: 16, total: 116 });
  });

  it('la orden guarda IVA 0 cuando el renglón es exento', async () => {
    const base = { sucursalId: 3, proveedorId: 5, almacenDestinoId: 7 };
    await service.createOrder({ ...base, items: [{ productoId: 501, cantidad: 2, costoUnitario: 50, iva: 0 }] } as any, 42);
    const data = prisma.ordenCompra.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ subtotal: 100, iva: 0, total: 100 });
    expect(data.detalles.create[0]).toMatchObject({ iva: 0, total: 100 });
  });

  const llave = { productoId_proveedorId: { productoId: 501, proveedorId: 5 } };

  it('actualiza sólo el costo de la liga con ese proveedor, o la crea como no preferida', async () => {
    await service.receive(dto as any, 42);
    // Sin `activo` ni `esPrincipal` en update: lo que capturó una persona se respeta
    expect(tx.productoProveedor.upsert.mock.calls).toEqual([[{
      where: llave,
      create: { productoId: 501, proveedorId: 5, ultimoCosto: 10, esPrincipal: false },
      update: { ultimoCosto: 10 },
    }]]);
  });

  it('con el mismo producto en varios renglones queda el último costo', async () => {
    const items = [10, 12].map((costoUnitario) => ({ ...dto.items[0], cantidadRecibida: 5, cantidadAceptada: 5, costoUnitario }));
    await service.receive({ ...dto, items } as any, 42);
    expect(tx.productoProveedor.upsert.mock.calls.map((c: any) => c[0].update)).toEqual([{ ultimoCosto: 10 }, { ultimoCosto: 12 }]);
  });

  it.each([
    ['todo se rechazó', { cantidadAceptada: 0, cantidadRechazada: 10 }],
    ['llegó sin costo', { costoUnitario: 0 }],
  ])('no toca el costo del proveedor si %s', async (_, cambio) => {
    await service.receive({ ...dto, items: [{ ...dto.items[0], ...cambio }] } as any, 42);
    expect(tx.productoProveedor.upsert).not.toHaveBeenCalled();
  });

  it('atribuye la CxP a la sucursal de la orden de compra', async () => {
    await service.receive(dto as any, 42);

    expect(tx.cuentaPagar.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ sucursalId: 3 }) }),
    );
  });
  // Recepciones: un renglón con 0 ya no se manda, así que se puede recibir una parte de la orden.
  const estatusFinal = () => tx.ordenCompra.update.mock.calls[0][0].data.estatus;
  const dosRenglones = () => {
    orden.detalles = [
      { id: 100, productoId: 501, cantidadOrdenada: 10, cantidadRecibida: 0 },
      { id: 101, productoId: 502, cantidadOrdenada: 5, cantidadRecibida: 0 },
    ] as any;
  };

  it('si falta un renglón de la orden, queda RECIBIDA_PARCIAL', async () => {
    dosRenglones();
    await service.receive(dto as any, 42);
    expect(estatusFinal()).toBe('RECIBIDA_PARCIAL');
  });

  it('si falta parte de un renglón, queda RECIBIDA_PARCIAL', async () => {
    const items = [{ ...dto.items[0], cantidadRecibida: 4, cantidadAceptada: 4 }];
    await service.receive({ ...dto, items } as any, 42);
    expect(estatusFinal()).toBe('RECIBIDA_PARCIAL');
  });

  it('al completar lo que faltaba de una orden parcial, queda RECIBIDA_TOTAL', async () => {
    orden.detalles = [
      { id: 100, productoId: 501, cantidadOrdenada: 10, cantidadRecibida: 10 },
      { id: 101, productoId: 502, cantidadOrdenada: 5, cantidadRecibida: 2 },
    ] as any;
    const items = [{ ...dto.items[0], productoId: 502, cantidadRecibida: 3, cantidadAceptada: 3 }];
    await service.receive({ ...dto, items } as any, 42);
    expect(estatusFinal()).toBe('RECIBIDA_TOTAL');
  });

  it('el mismo producto en dos renglones suma para completar la orden', async () => {
    const items = [6, 4].map((n) => ({ ...dto.items[0], cantidadRecibida: n, cantidadAceptada: n }));
    await service.receive({ ...dto, items } as any, 42);
    expect(estatusFinal()).toBe('RECIBIDA_TOTAL');
  });

  it('lista órdenes de varios estados separados por coma', async () => {
    await service.findAllOrders({ estatus: 'APROBADA,RECIBIDA_PARCIAL' });
    expect(prisma.ordenCompra.findMany.mock.calls[0][0].where.estatus).toEqual({ in: ['APROBADA', 'RECIBIDA_PARCIAL'] });
  });

  it('con un solo estado lo filtra igual que antes', async () => {
    await service.findAllOrders({ estatus: 'APROBADA' });
    expect(prisma.ordenCompra.findMany.mock.calls[0][0].where.estatus).toBe('APROBADA');
  });
});

describe('ReceivePurchaseDto: los renglones', () => {
  const errores = async (items: unknown[]) =>
    (await validate(plainToInstance(ReceivePurchaseDto, { ordenCompraId: 1, items }))).map((e) => e.property);

  it('no acepta una recepción sin renglones', async () => {
    expect(await errores([])).toEqual(['items']);
    expect(await errores([{ productoId: 1, cantidadRecibida: 1, cantidadAceptada: 1, costoUnitario: 1 }])).toEqual([]);
  });
});

// ADR-017: la autorización de los agentes pasa por estos métodos.
describe('ReceiveItemDto: el costo recibido', () => {
  const errores = async (costoUnitario: unknown) =>
    (await validate(plainToInstance(ReceiveItemDto, { productoId: 1, cantidadRecibida: 1, cantidadAceptada: 1, costoUnitario }))).map((e) => e.property);

  it('no acepta uno negativo; en 0 sí, porque hay bonificaciones', async () => {
    expect(await errores(-1)).toEqual(['costoUnitario']);
    expect(await errores(0)).toEqual([]);
    expect(await errores(14.25)).toEqual([]);
  });
});

describe('PurchasesService — aprobar, cancelar e IVA de órdenes', () => {
  let service: PurchasesService;
  let tx: any;
  let prisma: any;

  const orden = { id: 1, sucursalId: 3, estatus: 'BORRADOR', solicitudId: 9 };

  beforeEach(async () => {
    tx = {
      $queryRaw: jest.fn(),
      ordenCompra: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUnique: jest.fn().mockResolvedValue(orden),
        count: jest.fn().mockResolvedValue(0),
      },
      solicitudCompra: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    prisma = {
      ordenCompra: {
        findFirst: jest.fn().mockResolvedValue(orden),
        findUnique: jest.fn().mockResolvedValue(orden),
        update: jest.fn(),
        create: jest.fn(),
      },
      tenantSucursal: { findMany: jest.fn().mockResolvedValue([{ sucursalId: 3 }]) },
      $transaction: jest.fn((cb: any) => cb(tx)),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [PurchasesService, TenantScopeService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get<PurchasesService>(PurchasesService);
  });

  it('no aprueba una orden cancelada', async () => {
    prisma.ordenCompra.findFirst.mockResolvedValue({ ...orden, estatus: 'CANCELADA' });
    tx.ordenCompra.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.approveOrder(1, 42)).rejects.toThrow(BadRequestException);
    expect(prisma.ordenCompra.update).not.toHaveBeenCalled();
    expect(tx.solicitudCompra.updateMany).not.toHaveBeenCalled();
    expect(tx.ordenCompra.updateMany.mock.calls[0][0].where).toEqual({
      id: 1, estatus: { in: ['BORRADOR', 'PENDIENTE_APROBACION'] },
    });
  });

  it('no aprueba una orden de otra sucursal', async () => {
    prisma.ordenCompra.findFirst.mockResolvedValue(null);

    await expect(service.approveOrder(1, 42, 1)).rejects.toThrow(NotFoundException);
    expect(prisma.ordenCompra.findFirst.mock.calls[0][0].where).toEqual({ id: 1, sucursalId: { in: [3] } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('no cancela una orden de otra sucursal', async () => {
    prisma.ordenCompra.findFirst.mockResolvedValue(null);

    await expect(service.cancelOrder(1, 'x', 42, 1)).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('respeta el IVA 0', async () => {
    prisma.ordenCompra.findFirst.mockResolvedValue(null); // generateFolio()
    const dto = { sucursalId: 3, proveedorId: 5, almacenDestinoId: 7 };

    await service.createOrder({ ...dto, items: [{ productoId: 501, cantidad: 2, costoUnitario: 50, iva: 0 }] }, 42);
    expect(prisma.ordenCompra.create.mock.calls[0][0].data).toMatchObject({ subtotal: 100, iva: 0, total: 100 });
    expect(prisma.ordenCompra.create.mock.calls[0][0].data.detalles.create[0]).toMatchObject({ iva: 0, total: 100 });

    await service.createOrder({ ...dto, items: [{ productoId: 501, cantidad: 2, costoUnitario: 50 }] }, 42);
    expect(prisma.ordenCompra.create.mock.calls[1][0].data).toMatchObject({ subtotal: 100, iva: 16, total: 116 });
  });

  it('al aprobar una orden, su solicitud pendiente queda APROBADA', async () => {
    await service.approveOrder(1, 42);

    expect(tx.solicitudCompra.updateMany).toHaveBeenCalledWith({
      where: { id: 9, estatus: 'PENDIENTE_APROBACION' },
      data: { estatus: 'APROBADA', aprobadoPor: 42, fechaAprobacion: expect.any(Date) },
    });
  });

  it('al cancelar la última orden viva de una solicitud pendiente, queda RECHAZADA con el motivo', async () => {
    await service.cancelOrder(1, 'muy caro', 42);

    expect(tx.ordenCompra.count).toHaveBeenCalledWith({ where: { solicitudId: 9, estatus: { not: 'CANCELADA' } } });
    expect(tx.solicitudCompra.updateMany).toHaveBeenCalledWith({
      where: { id: 9, estatus: 'PENDIENTE_APROBACION' },
      data: { estatus: 'RECHAZADA', motivoRechazo: 'muy caro' },
    });
  });

  it.each([undefined, null, '', '   ', 5])('no cancela sin un motivo escrito (%p)', async (motivo: any) => {
    await expect(service.cancelOrder(1, motivo, 42)).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('guarda el motivo sin espacios sobrantes', async () => {
    await service.cancelOrder(1, '  muy caro ', 42);
    expect(tx.ordenCompra.updateMany.mock.calls[0][0].data.motivoCancelacion).toBe('muy caro');
  });

  it('si la solicitud tiene otra orden sin cancelar, no se toca', async () => {
    tx.ordenCompra.count.mockResolvedValue(1);

    await service.cancelOrder(1, 'muy caro', 42);
    expect(tx.solicitudCompra.updateMany).not.toHaveBeenCalled();
  });

  it('si la orden cambió de estado mientras se cancelaba, no la cancela', async () => {
    tx.ordenCompra.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.cancelOrder(1, 'x', 42)).rejects.toThrow(BadRequestException);
    expect(tx.ordenCompra.updateMany.mock.calls[0][0].where).toEqual({
      id: 1, estatus: { notIn: ['CANCELADA', 'RECIBIDA_TOTAL'] },
    });
    expect(tx.solicitudCompra.updateMany).not.toHaveBeenCalled();
  });

  it.each(['CANCELADA', 'RECIBIDA_TOTAL'])('no cancela una orden %s', async (estatus) => {
    prisma.ordenCompra.findFirst.mockResolvedValue({ ...orden, estatus });

    await expect(service.cancelOrder(1, 'x', 42)).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
