import 'dart:async';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart';
import '../api/api_client.dart';
import '../data/models.dart';
import '../data/store.dart';
import '../sync/sync_engine.dart';
import '../util/uuid.dart';

/// Estado de la app: sesión, lo descargado y la cola de operaciones.
/// Todo lo que el usuario hace se guarda primero en el teléfono y luego se manda.
class AppState extends ChangeNotifier {
  final Store store;
  AppState(this.store);

  Sesion? _sesion;
  ApiClient? _api;
  SyncEngine? _sync;
  Arranque? arranque;
  List<Operacion> operaciones = [];
  bool cargando = true;
  bool ocupado = false;
  String? aviso;
  DateTime? ultimaSync;
  StreamSubscription? _red;
  Timer? _reloj;

  bool get conSesion => _sesion?.accessToken != null;
  String get servidor => _sesion?.servidor ?? '';
  int get porEnviar => operaciones.where((o) => o.estado == EstadoOperacion.pendiente).length;
  int get rechazadas => operaciones.where((o) => o.estado == EstadoOperacion.rechazada).length;

  Future<void> iniciar() async {
    final s = await store.leerJson('sesion');
    if (s != null) _usar(Sesion.fromJson(s));
    final a = await store.leerJson('arranque');
    if (a != null) arranque = Arranque.fromJson(a);
    operaciones = await store.operaciones();
    final u = await store.leer('ultimaSync');
    ultimaSync = u == null ? null : DateTime.tryParse(u);
    cargando = false;
    notifyListeners();
    _escucharRed();
    if (conSesion) unawaited(actualizar(silencioso: true));
  }

  void _usar(Sesion s) {
    _sesion = s;
    _api = ApiClient(s, alCambiarTokens: (x) => store.escribirJson('sesion', x.toJson()));
    _sync = SyncEngine(store, _api!.sincronizar);
  }

  void _escucharRed() {
    _red ??= Connectivity().onConnectivityChanged.listen((r) {
      if (!r.contains(ConnectivityResult.none) && porEnviar > 0) unawaited(sincronizar());
    }, onError: (_) {});
    _reloj ??= Timer.periodic(const Duration(minutes: 2), (_) {
      if (porEnviar > 0) unawaited(sincronizar());
    });
  }

  Future<void> entrar(String servidor, String usuario, String contrasena) async {
    final anterior = await store.leer('usuario');
    final otro = anterior != null && anterior.toLowerCase() != usuario.trim().toLowerCase();
    // Lo que dejó otro usuario sin mandar se mandaría a su nombre: primero que lo mande él.
    if (otro && porEnviar > 0) {
      throw ApiError(409, 'Hay $porEnviar operaciones de $anterior sin mandar. Que $anterior entre y sincronice antes de cambiar de usuario.');
    }
    final s = Sesion(servidor: ApiClient.normalizarServidor(servidor), usuario: usuario.trim());
    final api = ApiClient(s, alCambiarTokens: (_) async {});
    await api.login(usuario.trim(), contrasena);
    if (otro) {
      // Lo descargado y lo hecho por el usuario anterior ya no sirve en este teléfono.
      await store.escribir('arranque', null);
      arranque = null;
      for (final o in operaciones) {
        await store.borrarOperacion(o.uuid);
      }
      operaciones = [];
    }
    await store.escribir('usuario', usuario.trim());
    await store.escribirJson('sesion', s.toJson());
    _usar(s);
    await store.escribir('servidor', servidor);
    await actualizar();
  }

  Future<void> salir() async {
    await store.escribir('sesion', null);
    _sesion = null;
    _api = null;
    _sync = null;
    notifyListeners();
  }

  /// Manda lo pendiente y baja el trabajo del día. Sin señal se queda con lo que tiene.
  Future<void> actualizar({bool silencioso = false}) async {
    if (_api == null) return;
    ocupado = true;
    notifyListeners();
    try {
      await sincronizar(notificar: false);
      final a = await _api!.arranque();
      await store.escribirJson('arranque', a);
      arranque = Arranque.fromJson(a);
      aviso = null;
    } on ApiError catch (e) {
      if (e.status == 401) {
        await salir();
        aviso = 'La sesión venció: vuelve a entrar';
      } else if (!silencioso || arranque == null) {
        aviso = e.sinConexion ? 'Sin señal: trabajas con lo descargado${arranque != null ? ' el ${_hora(arranque!.generado)}' : ''}' : e.mensaje;
      }
    } finally {
      ocupado = false;
      notifyListeners();
    }
  }

  Future<ResumenSync?> sincronizar({bool notificar = true}) async {
    final s = _sync;
    if (s == null || s.corriendo) return null;
    final r = await s.sincronizar();
    await s.limpiar();
    operaciones = await store.operaciones();
    if (!r.sinConexion) {
      ultimaSync = DateTime.now();
      await store.escribir('ultimaSync', ultimaSync!.toIso8601String());
    }
    if (notificar) notifyListeners();
    return r;
  }

  /// Guarda la operación en el teléfono y trata de mandarla.
  Future<void> registrar(String tipo, Map<String, dynamic> datos, String descripcion) async {
    final op = Operacion(uuid: uuidV4(), tipo: tipo, fecha: DateTime.now(), datos: datos, descripcion: descripcion);
    await store.guardarOperacion(op);
    operaciones = await store.operaciones();
    notifyListeners();
    unawaited(sincronizar());
  }

  Future<void> descartar(Operacion op) async {
    await store.borrarOperacion(op.uuid);
    operaciones = await store.operaciones();
    notifyListeners();
  }

  /// La operación que ya se hizo en el teléfono para esta parada (aunque no se haya mandado).
  Operacion? operacionDeParada(int paradaId) {
    for (final o in operaciones.reversed) {
      if (o.paradaId == paradaId && o.estado != EstadoOperacion.rechazada) return o;
    }
    return null;
  }

  /// Estado de la parada contando lo hecho en el teléfono.
  String estadoParada(Parada p) {
    final o = operacionDeParada(p.id);
    // Ya enviada y descargada otra vez: manda lo que dice el servidor (p. ej. entregada en parte).
    if (o == null || (o.estado == EstadoOperacion.aplicada && p.estatus != 'PENDIENTE')) return p.estatus;
    return o.tipo == 'ENTREGA' ? 'ENTREGADO' : 'NO_ENTREGADO';
  }

  /// Operaciones de hoy de este cliente (pedido o visita) hechas en el teléfono.
  List<Operacion> deCliente(int clienteId) =>
      operaciones.where((o) => o.clienteId == clienteId && (o.tipo == 'PEDIDO' || o.tipo == 'VISITA') && _esHoy(o.fecha)).toList();

  static bool _esHoy(DateTime f) {
    final n = DateTime.now();
    return f.year == n.year && f.month == n.month && f.day == n.day;
  }

  static String _hora(DateTime d) {
    final l = d.toLocal();
    return '${l.day}/${l.month} ${l.hour.toString().padLeft(2, '0')}:${l.minute.toString().padLeft(2, '0')}';
  }

  @override
  void dispose() {
    _red?.cancel();
    _reloj?.cancel();
    super.dispose();
  }
}
