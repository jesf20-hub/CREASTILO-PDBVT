import 'package:erp_abarrotes_mobile/api/api_client.dart';
import 'package:erp_abarrotes_mobile/data/models.dart';
import 'package:erp_abarrotes_mobile/data/store.dart';
import 'package:erp_abarrotes_mobile/sync/sync_engine.dart';
import 'package:erp_abarrotes_mobile/util/uuid.dart';
import 'package:flutter_test/flutter_test.dart';

Operacion op(String tipo, {int minuto = 0, Map<String, dynamic>? datos}) => Operacion(
      uuid: uuidV4(), tipo: tipo, fecha: DateTime(2026, 12, 22, 10, minuto), datos: datos ?? {'clienteId': 1}, descripcion: tipo);

void main() {
  test('aplicada y rechazada quedan marcadas; sin respuesta sigue pendiente', () async {
    final s = MemoryStore();
    final a = op('PEDIDO', minuto: 1), b = op('VISITA', minuto: 2), c = op('PEDIDO', minuto: 3);
    for (final o in [a, b, c]) {
      await s.guardarOperacion(o);
    }
    final engine = SyncEngine(s, (ops) async => [
          {'uuid': a.uuid, 'estado': 'APLICADA', 'referencia': {'tipo': 'PEDIDO', 'id': 5, 'folio': 'PD-5'}},
          {'uuid': b.uuid, 'estado': 'RECHAZADA', 'mensaje': 'Esta visita ya terminó en pedido'},
          {'uuid': c.uuid, 'estado': 'ERROR', 'mensaje': 'Error del servidor; se reintentará'},
        ]);
    final r = await engine.sincronizar();
    expect([r.aplicadas, r.rechazadas, r.pendientes], [1, 1, 1]);
    final ops = {for (final o in await s.operaciones()) o.uuid: o};
    expect(ops[a.uuid]!.estado, EstadoOperacion.aplicada);
    expect(ops[a.uuid]!.folio, 'PD-5');
    expect(ops[b.uuid]!.estado, EstadoOperacion.rechazada);
    expect(ops[b.uuid]!.mensaje, contains('pedido'));
    expect(ops[c.uuid]!.estado, EstadoOperacion.pendiente);
    expect(ops[c.uuid]!.intentos, 1);
  });

  test('sin conexión no pierde nada y la siguiente vez manda lo mismo (mismo uuid)', () async {
    final s = MemoryStore();
    final a = op('PEDIDO');
    await s.guardarOperacion(a);
    var conSenal = false;
    final enviados = <String>[];
    final engine = SyncEngine(s, (ops) async {
      enviados.addAll(ops.map((o) => o['uuid'] as String));
      if (!conSenal) throw ApiError(0, 'Sin conexión con el servidor');
      return [for (final o in ops) {'uuid': o['uuid'], 'estado': 'APLICADA'}];
    });
    final r1 = await engine.sincronizar();
    expect(r1.sinConexion, isTrue);
    expect((await s.operaciones()).single.estado, EstadoOperacion.pendiente);
    conSenal = true;
    await engine.sincronizar();
    expect((await s.operaciones()).single.estado, EstadoOperacion.aplicada);
    expect(enviados, [a.uuid, a.uuid]);
    // Ya aplicada: no se vuelve a mandar.
    await engine.sincronizar();
    expect(enviados.length, 2);
  });

  test('manda en el orden en que se hicieron y en lotes', () async {
    final s = MemoryStore();
    final tarde = op('PEDIDO', minuto: 30), temprano = op('ENTREGA', minuto: 5), medio = op('VISITA', minuto: 10);
    for (final o in [tarde, temprano, medio]) {
      await s.guardarOperacion(o);
    }
    final lotes = <List<String>>[];
    final engine = SyncEngine(s, (ops) async {
      lotes.add(ops.map((o) => o['tipo'] as String).toList());
      return [for (final o in ops) {'uuid': o['uuid'], 'estado': 'APLICADA'}];
    }, lote: 2);
    await engine.sincronizar();
    expect(lotes, [['ENTREGA', 'VISITA'], ['PEDIDO']]);
  });

  test('un 400 del lote se reparte: la mala se rechaza y las demás pasan', () async {
    final s = MemoryStore();
    final buena = op('PEDIDO', minuto: 1), mala = op('PEDIDO', minuto: 2, datos: {'roto': true});
    await s.guardarOperacion(buena);
    await s.guardarOperacion(mala);
    final engine = SyncEngine(s, (ops) async {
      if (ops.any((o) => (o['datos'] as Map)['roto'] == true)) throw ApiError(400, 'datos inválidos');
      return [for (final o in ops) {'uuid': o['uuid'], 'estado': 'APLICADA'}];
    });
    final r = await engine.sincronizar();
    expect(r.aplicadas, 1);
    expect(r.rechazadas, 1);
    final ops = {for (final o in await s.operaciones()) o.uuid: o};
    expect(ops[mala.uuid]!.mensaje, 'datos inválidos');
  });

  test('limpiar borra sólo las aplicadas viejas', () async {
    final s = MemoryStore();
    final vieja = op('PEDIDO')..estado = EstadoOperacion.aplicada;
    final rechazada = op('VISITA')..estado = EstadoOperacion.rechazada;
    final pendiente = op('PEDIDO');
    for (final o in [vieja, rechazada, pendiente]) {
      await s.guardarOperacion(o);
    }
    final n = await SyncEngine(s, (_) async => []).limpiar(ahora: DateTime(2026, 12, 30));
    expect(n, 1);
    expect((await s.operaciones()).map((o) => o.uuid).toSet(), {rechazada.uuid, pendiente.uuid});
  });

  test('no corre dos sincronizaciones a la vez', () async {
    final s = MemoryStore();
    await s.guardarOperacion(op('PEDIDO'));
    var llamadas = 0;
    final engine = SyncEngine(s, (ops) async {
      llamadas++;
      await Future<void>.delayed(const Duration(milliseconds: 20));
      return [for (final o in ops) {'uuid': o['uuid'], 'estado': 'APLICADA'}];
    });
    final r = await Future.wait([engine.sincronizar(), engine.sincronizar()]);
    expect(llamadas, 1);
    expect(r[1].error, isNotNull);
  });
}
