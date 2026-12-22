import '../api/api_client.dart';
import '../data/models.dart';
import '../data/store.dart';

typedef Enviar = Future<List<Map<String, dynamic>>> Function(List<Map<String, dynamic>> operaciones);

class ResumenSync {
  final int aplicadas;
  final int rechazadas;
  final int pendientes;
  final String? error;
  const ResumenSync({this.aplicadas = 0, this.rechazadas = 0, this.pendientes = 0, this.error});
  bool get sinConexion => error != null;
}

/// Manda al servidor lo que se hizo sin señal, en el orden en que se hizo.
///
/// - APLICADA: queda como hecha (con su folio).
/// - RECHAZADA: el servidor no la acepta (regla de negocio); se muestra y no se reintenta.
/// - ERROR / EN_PROCESO / sin respuesta / sin conexión: sigue pendiente y se reintenta.
/// El servidor reconoce el uuid: reenviar una operación nunca la aplica dos veces.
class SyncEngine {
  final Store store;
  final Enviar enviar;
  final int lote;
  bool _corriendo = false;

  SyncEngine(this.store, this.enviar, {this.lote = 50});

  bool get corriendo => _corriendo;

  Future<ResumenSync> sincronizar() async {
    if (_corriendo) return const ResumenSync(error: 'Ya se está sincronizando');
    _corriendo = true;
    var aplicadas = 0, rechazadas = 0;
    try {
      final pendientes = (await store.operaciones()).where((o) => o.estado == EstadoOperacion.pendiente).toList();
      for (var i = 0; i < pendientes.length; i += lote) {
        final grupo = pendientes.sublist(i, i + lote > pendientes.length ? pendientes.length : i + lote);
        List<Map<String, dynamic>> res;
        try {
          res = await _mandar(grupo);
        } on ApiError catch (e) {
          for (final o in grupo) {
            o.intentos++;
            await store.guardarOperacion(o);
          }
          return ResumenSync(aplicadas: aplicadas, rechazadas: rechazadas, pendientes: await _quedan(), error: e.mensaje);
        }
        final porUuid = {for (final r in res) r['uuid'] as String: r};
        for (final o in grupo) {
          final r = porUuid[o.uuid];
          switch (r?['estado']) {
            case 'APLICADA':
              o.estado = EstadoOperacion.aplicada;
              o.folio = ((r!['referencia'] as Map?)?['folio'])?.toString();
              o.mensaje = null;
              aplicadas++;
            case 'RECHAZADA':
              o.estado = EstadoOperacion.rechazada;
              o.mensaje = (r!['mensaje'] ?? 'Rechazada por el servidor').toString();
              rechazadas++;
            default:
              o.intentos++;
              o.mensaje = r?['mensaje']?.toString();
          }
          await store.guardarOperacion(o);
        }
      }
      return ResumenSync(aplicadas: aplicadas, rechazadas: rechazadas, pendientes: await _quedan());
    } finally {
      _corriendo = false;
    }
  }

  /// Si el servidor rechaza el lote completo (400 por una operación mal formada), se manda
  /// una por una para que la mala no detenga a las demás.
  Future<List<Map<String, dynamic>>> _mandar(List<Operacion> grupo) async {
    try {
      return await enviar(grupo.map((o) => o.aEnvio()).toList());
    } on ApiError catch (e) {
      if (e.status != 400) rethrow;
      if (grupo.length == 1) return [{'uuid': grupo.first.uuid, 'estado': 'RECHAZADA', 'mensaje': e.mensaje}];
      final out = <Map<String, dynamic>>[];
      for (final o in grupo) {
        out.addAll(await _mandar([o]));
      }
      return out;
    }
  }

  Future<int> _quedan() async => (await store.operaciones()).where((o) => o.estado == EstadoOperacion.pendiente).length;

  /// Las ya aplicadas se borran después de unos días (el historial vive en el servidor).
  Future<int> limpiar({Duration despuesDe = const Duration(days: 3), DateTime? ahora}) async {
    final limite = (ahora ?? DateTime.now()).subtract(despuesDe);
    var n = 0;
    for (final o in await store.operaciones()) {
      if (o.estado == EstadoOperacion.aplicada && o.fecha.isBefore(limite)) {
        await store.borrarOperacion(o.uuid);
        n++;
      }
    }
    return n;
  }
}
