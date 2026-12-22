import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;

/// Error que contestó el servidor (status) o falta de conexión (status 0).
class ApiError implements Exception {
  final int status;
  final String mensaje;
  ApiError(this.status, this.mensaje);
  bool get sinConexion => status == 0;
  @override
  String toString() => mensaje;
}

/// Sesión guardada: el servidor y los tokens.
class Sesion {
  String servidor;
  String? usuario;
  String? accessToken;
  String? refreshToken;
  Sesion({required this.servidor, this.usuario, this.accessToken, this.refreshToken});

  Map<String, dynamic> toJson() => {'servidor': servidor, 'usuario': usuario, 'accessToken': accessToken, 'refreshToken': refreshToken};
  factory Sesion.fromJson(Map<String, dynamic> j) =>
      Sesion(servidor: j['servidor'] as String, usuario: j['usuario'] as String?, accessToken: j['accessToken'] as String?, refreshToken: j['refreshToken'] as String?);
}

/// Cliente del API del ERP. Las respuestas vienen como {success, data}: aquí se desenvuelven.
class ApiClient {
  final http.Client _http;
  final Sesion sesion;
  final Future<void> Function(Sesion) alCambiarTokens;
  final Duration espera;

  ApiClient(this.sesion, {http.Client? cliente, required this.alCambiarTokens, this.espera = const Duration(seconds: 25)})
      : _http = cliente ?? http.Client();

  /// "192.168.1.10:3100" → "http://192.168.1.10:3100/api/v1".
  static String normalizarServidor(String s) {
    var t = s.trim().replaceAll(RegExp(r'/+$'), '');
    if (!t.startsWith(RegExp(r'https?://'))) t = 'http://$t';
    if (!t.endsWith('/api/v1')) t = '$t/api/v1';
    return t;
  }

  Uri _uri(String ruta) => Uri.parse('${sesion.servidor}$ruta');

  Map<String, String> get _cabeceras => {
        'Content-Type': 'application/json',
        if (sesion.accessToken != null) 'Authorization': 'Bearer ${sesion.accessToken}',
      };

  Future<dynamic> _enviar(String metodo, String ruta, Object? cuerpo, {bool reintento = true}) async {
    http.Response r;
    try {
      final req = http.Request(metodo, _uri(ruta))..headers.addAll(_cabeceras);
      if (cuerpo != null) req.body = jsonEncode(cuerpo);
      r = await http.Response.fromStream(await _http.send(req).timeout(espera));
    } on TimeoutException {
      throw ApiError(0, 'El servidor no contestó');
    } catch (_) {
      throw ApiError(0, 'Sin conexión con el servidor');
    }
    if (r.statusCode == 401 && reintento && sesion.refreshToken != null && ruta != '/auth/refresh') {
      if (await _renovar()) return _enviar(metodo, ruta, cuerpo, reintento: false);
    }
    dynamic j;
    try {
      j = r.body.isEmpty ? null : jsonDecode(utf8.decode(r.bodyBytes));
    } catch (_) {
      j = null;
    }
    if (r.statusCode >= 200 && r.statusCode < 300) {
      return (j is Map && j.containsKey('data')) ? j['data'] : j;
    }
    final m = j is Map ? j['message'] : null;
    throw ApiError(r.statusCode, m is List ? m.join('; ') : (m?.toString() ?? 'Error ${r.statusCode}'));
  }

  Future<bool> _renovar() async {
    try {
      final d = await _enviar('POST', '/auth/refresh', {'refreshToken': sesion.refreshToken}, reintento: false);
      sesion.accessToken = d['accessToken'] as String?;
      sesion.refreshToken = (d['refreshToken'] as String?) ?? sesion.refreshToken;
      await alCambiarTokens(sesion);
      return sesion.accessToken != null;
    } on ApiError {
      return false;
    }
  }

  Future<void> login(String usuario, String contrasena) async {
    final d = await _enviar('POST', '/auth/login', {'username': usuario, 'password': contrasena}, reintento: false);
    if (d is! Map || d['accessToken'] == null) {
      throw ApiError(400, d is Map && d['requiresTwoFactor'] == true ? 'Este usuario usa doble factor: entra desde la computadora' : 'Respuesta inesperada del servidor');
    }
    sesion.accessToken = d['accessToken'] as String;
    sesion.refreshToken = d['refreshToken'] as String?;
    await alCambiarTokens(sesion);
  }

  Future<Map<String, dynamic>> arranque() async => ((await _enviar('GET', '/movil/arranque', null)) as Map).cast<String, dynamic>();

  Future<List<Map<String, dynamic>>> sincronizar(List<Map<String, dynamic>> operaciones) async {
    final d = await _enviar('POST', '/movil/sincronizar', {'operaciones': operaciones});
    return (d as List).map((x) => (x as Map).cast<String, dynamic>()).toList();
  }
}
