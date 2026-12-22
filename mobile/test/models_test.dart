import 'package:erp_abarrotes_mobile/api/api_client.dart';
import 'package:erp_abarrotes_mobile/data/models.dart';
import 'package:erp_abarrotes_mobile/util/uuid.dart';
import 'package:flutter_test/flutter_test.dart';

/// Recorte real de GET /movil/arranque (decimales llegan como texto).
final arranque = {
  'generado': '2026-12-22T17:50:00.000Z',
  'dia': '2026-12-22',
  'usuario': {'id': 9, 'nombre': 'Juan', 'apellidos': 'Pérez', 'sucursalId': 1},
  'roles': {'chofer': true, 'vendedor': false, 'visitas': false},
  'productos': [
    {'id': 9, 'codigoInterno': 'HER-009', 'codigoBarras': '7501003', 'descripcionCorta': 'Frijoles Herdez 500g', 'precioMenudeo': '28', 'iva': '16', 'ventaPorPeso': false, 'unidad': 'pza'},
    {'id': 28, 'codigoInterno': '95516', 'codigoBarras': null, 'descripcionCorta': 'Queso kg', 'precioMenudeo': '160.5', 'iva': '0', 'ventaPorPeso': true, 'unidad': 'kg'},
  ],
  'motivos': [{'id': 1, 'tipo': 'NO_ENTREGA', 'descripcion': 'Cerrado'}, {'id': 2, 'tipo': 'VISITA', 'descripcion': 'Tiene surtido'}],
  'rutas': [
    {
      'id': 6, 'folio': 'RT-6', 'nombre': 'Camioneta 1', 'estatus': 'CARGADA',
      'paradas': [
        {
          'id': 11, 'secuencia': 2, 'estatus': 'PENDIENTE', 'pedidoId': 4,
          'cliente': {'id': 3, 'razonSocial': 'María López', 'nombreComercial': '', 'direccion': 'Juárez 10', 'colonia': 'Centro'},
          'pedido': {'folio': 'PD-4', 'subtotal': '100', 'iva': '16', 'total': '116', 'detalles': [
            {'id': 40, 'productoId': 9, 'cantidad': '4', 'cantidadEnTransito': '4', 'precioUnitario': '25', 'producto': {'descripcionCorta': 'Frijoles Herdez 500g'}},
            {'id': 41, 'productoId': 7, 'cantidad': '1', 'cantidadEnTransito': '0', 'precioUnitario': '30', 'producto': {'descripcionCorta': 'Sabritas'}},
          ]},
        },
        {
          'id': 10, 'secuencia': 1, 'estatus': 'ENTREGADO', 'pedidoId': 3,
          'cliente': {'id': 2, 'razonSocial': 'Abarrotes SA', 'nombreComercial': 'Abarrotes Lupita'},
          'pedido': {'folio': 'PD-3', 'subtotal': '0', 'iva': '0', 'detalles': []},
        },
      ],
    },
  ],
  'agenda': null,
  'clientes': [],
  'carteraAsignada': false,
};

void main() {
  test('lee el arranque con decimales como texto', () {
    final a = Arranque.fromJson(arranque);
    expect(a.chofer, isTrue);
    expect(a.nombreUsuario, 'Juan Pérez');
    expect(a.producto(28)!.precio, 160.5);
    expect(a.producto(28)!.ventaPorPeso, isTrue);
    expect(a.motivosDe('NO_ENTREGA').single.descripcion, 'Cerrado');
    final r = a.rutas.single;
    expect(r.paradas.map((p) => p.id), [10, 11], reason: 'ordenadas por secuencia');
    final p = r.paradas[1];
    expect(p.cliente.nombre, 'María López', reason: 'sin nombre comercial usa la razón social');
    expect(p.cliente.direccion, 'Juárez 10, Centro');
    expect(p.lineas.length, 1, reason: 'lo que no va en la camioneta no se muestra');
  });

  test('importe de la entrega con el IVA del pedido', () {
    final p = Arranque.fromJson(arranque).rutas.single.paradas[1];
    expect(p.importe(const {}), 116.0);
    expect(p.importe({40: 2}), 58.0);
  });

  test('buscar producto por nombre, código interno o de barras', () {
    final q = Arranque.fromJson(arranque).producto(9)!;
    expect(q.coincide('herdez'), isTrue);
    expect(q.coincide('HER-009'), isTrue);
    expect(q.coincide('7501003'), isTrue);
    expect(q.coincide('750'), isFalse, reason: 'el código se compara completo');
  });

  test('formatos', () {
    expect(cantidad(2), '2');
    expect(cantidad(1.25), '1.25');
    expect(cantidad(0.3333), '0.333');
    expect(dinero(1234.5), '\$1234.50');
    expect(numero('12.50'), 12.5);
    expect(numero(null), 0);
  });

  test('operación ida y vuelta (lo que se guarda en el teléfono)', () {
    final o = Operacion(uuid: uuidV4(), tipo: 'ENTREGA', fecha: DateTime.utc(2026, 12, 22, 17), datos: {'rutaId': 6, 'paradaId': 11, 'tipoVenta': 'CONTADO'}, descripcion: 'x');
    final b = Operacion.fromJson(o.toJson());
    expect(b.paradaId, 11);
    expect(b.estado, EstadoOperacion.pendiente);
    expect(o.aEnvio()['fecha'], '2026-12-22T17:00:00.000Z');
  });

  test('uuid v4 válido y distinto cada vez', () {
    final re = RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$');
    final xs = List.generate(500, (_) => uuidV4());
    expect(xs.every(re.hasMatch), isTrue);
    expect(xs.toSet().length, 500);
  });

  test('servidor escrito a mano', () {
    expect(ApiClient.normalizarServidor('192.168.1.10:3100'), 'http://192.168.1.10:3100/api/v1');
    expect(ApiClient.normalizarServidor('https://erp.mitienda.mx/'), 'https://erp.mitienda.mx/api/v1');
    expect(ApiClient.normalizarServidor('http://x:3100/api/v1'), 'http://x:3100/api/v1');
  });
}
