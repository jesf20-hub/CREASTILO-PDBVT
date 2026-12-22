import { diaIso, diasDeVisita } from './visitas.service';
import { estatusPorEntrega, pendienteLinea } from '../rutas/rutas.service';

describe('Días de visita', () => {
  it('lee el formato nuevo y el texto que ya había', () => {
    expect(diasDeVisita('1,3,5')).toEqual([1, 3, 5]);
    expect(diasDeVisita('Lunes')).toEqual([1]);
    expect(diasDeVisita('miércoles y SÁBADO')).toEqual([3, 6]);
    expect(diasDeVisita('mar, jue')).toEqual([2, 4]);
    expect(diasDeVisita('')).toEqual([]);
    expect(diasDeVisita(null)).toEqual([]);
    expect(diasDeVisita('8, mañana')).toEqual([]);
  });

  it('día ISO de una fecha (lunes = 1, domingo = 7)', () => {
    expect(diaIso('2026-12-21')).toBe(1);
    expect(diaIso('2026-12-27')).toBe(7);
  });
});

describe('Pedidos en ruta', () => {
  it('lo pendiente no cuenta lo entregado ni lo que va en la camioneta', () => {
    expect(pendienteLinea({ cantidad: 10, cantidadEntregada: 3, cantidadEnTransito: 4 })).toBe(3);
  });

  it('estatus del pedido según lo entregado', () => {
    expect(estatusPorEntrega([{ cantidad: 5, cantidadEntregada: 0 }])).toBe('PENDIENTE');
    expect(estatusPorEntrega([{ cantidad: 5, cantidadEntregada: 5 }, { cantidad: 2, cantidadEntregada: 2 }])).toBe('ENTREGADO');
    expect(estatusPorEntrega([{ cantidad: 5, cantidadEntregada: 5 }, { cantidad: 2, cantidadEntregada: 0 }])).toBe('ENTREGADO_PARCIAL');
  });
});
