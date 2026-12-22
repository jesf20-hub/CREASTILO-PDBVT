import { PreciosService } from './precios.service';
import { inicioDelDia } from '../common/utils/fechas';

describe('PreciosService', () => {
  describe('elegirRenglon', () => {
    const renglones = [
      { cantidadMinima: 1, precio: 20 },
      { cantidadMinima: 12, precio: 18 },
      { cantidadMinima: 48, precio: 16.5 },
    ];
    it('toma el de mayor cantidad mínima que alcanza', () => {
      expect(PreciosService.elegirRenglon(renglones, 1)?.precio).toBe(20);
      expect(PreciosService.elegirRenglon(renglones, 11.999)?.precio).toBe(20);
      expect(PreciosService.elegirRenglon(renglones, 12)?.precio).toBe(18);
      expect(PreciosService.elegirRenglon(renglones, 100)?.precio).toBe(16.5);
    });
    it('sin renglón que alcance devuelve null', () => {
      expect(PreciosService.elegirRenglon([{ cantidadMinima: 5, precio: 1 }], 2)).toBeNull();
      expect(PreciosService.elegirRenglon([], 2)).toBeNull();
    });
  });

  describe('resolver', () => {
    const producto = { id: 1, precioMenudeo: 25, precioMayoreo: 22, precioDistribuidor: 0 };
    const crear = (cliente: any, renglones: any[]) => {
      const prisma: any = {
        producto: { findMany: jest.fn().mockResolvedValue([producto]) },
        cliente: { findUnique: jest.fn().mockResolvedValue(cliente) },
        listaPrecioItem: { findMany: jest.fn().mockResolvedValue(renglones) },
      };
      return new PreciosService(prisma);
    };

    it('sin cliente usa el precio base por omisión', async () => {
      const s = crear(null, []);
      expect((await s.resolver({ items: [{ productoId: 1 }] }))[0]).toMatchObject({ precio: 25, origen: 'BASE', base: 'MENUDEO' });
      expect((await s.resolver({ basePorOmision: 'MAYOREO', items: [{ productoId: 1 }] }))[0].precio).toBe(22);
    });

    it('con lista aplica el renglón por cantidad y si no, la base de la lista', async () => {
      const lista = { id: 3, nombre: 'Tienditas', base: 'MAYOREO', activa: true };
      const s = crear({ listaPrecio: lista }, [{ productoId: 1, cantidadMinima: 10, precio: 20 }]);
      const [poca, mucha] = await s.resolver({ clienteId: 7, items: [{ productoId: 1, cantidad: 3 }, { productoId: 1, cantidad: 10 }] });
      expect(poca).toMatchObject({ precio: 22, origen: 'BASE', lista: 'Tienditas', base: 'MAYOREO' });
      expect(mucha).toMatchObject({ precio: 20, origen: 'LISTA', cantidadMinima: 10 });
    });

    it('una lista inactiva no aplica, y un precio base en 0 cae a menudeo', async () => {
      const s = crear({ listaPrecio: { id: 3, nombre: 'Vieja', base: 'DISTRIBUIDOR', activa: false } }, []);
      expect((await s.resolver({ clienteId: 7, items: [{ productoId: 1 }] }))[0]).toMatchObject({ precio: 25, lista: null });
      const s2 = crear({ listaPrecio: { id: 4, nombre: 'Dist', base: 'DISTRIBUIDOR', activa: true } }, []);
      expect((await s2.resolver({ clienteId: 7, items: [{ productoId: 1 }] }))[0].precio).toBe(25);
    });
  });

  describe('registrarCambiosProducto', () => {
    const s = new PreciosService({} as any);
    it('anota sólo los precios que cambiaron', async () => {
      const db: any = { cambioPrecio: { createMany: jest.fn() } };
      const n = await s.registrarCambiosProducto(db, 5, { precioMenudeo: 10, precioMayoreo: 9 }, { precioMenudeo: 10, precioMayoreo: 8.5, precioCompra: undefined }, 2);
      expect(n).toBe(1);
      expect(db.cambioPrecio.createMany.mock.calls[0][0].data[0]).toMatchObject({ campo: 'MAYOREO', precioAnterior: 9, precioNuevo: 8.5, usuarioId: 2 });
    });
    it('en un alta no anota los precios en 0', async () => {
      const db: any = { cambioPrecio: { createMany: jest.fn() } };
      const n = await s.registrarCambiosProducto(db, 5, null, { precioCompra: 7, precioMenudeo: 10, precioMayoreo: 0, precioDistribuidor: 0 });
      expect(n).toBe(2);
    });
  });

  it('inicioDelDia da la medianoche de la tienda en UTC', () => {
    const prev = process.env.TZ_NEGOCIO;
    process.env.TZ_NEGOCIO = 'America/Chihuahua';
    expect(inicioDelDia('2026-12-22').toISOString()).toBe('2026-12-22T06:00:00.000Z');
    process.env.TZ_NEGOCIO = 'America/Mexico_City';
    expect(inicioDelDia('2026-07-01').toISOString()).toBe('2026-07-01T06:00:00.000Z');
    process.env.TZ_NEGOCIO = 'America/Tijuana';
    expect(inicioDelDia('2026-07-01').toISOString()).toBe('2026-07-01T07:00:00.000Z');
    process.env.TZ_NEGOCIO = prev;
  });
});
