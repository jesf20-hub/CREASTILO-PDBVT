import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import 'models.dart';
import 'store.dart';

/// Almacén para la versión web (pruebas en el navegador): localStorage.
class PrefsStore extends Store {
  static const _ops = 'erp.operaciones';

  @override
  Future<String?> leer(String clave) async => (await SharedPreferences.getInstance()).getString('erp.$clave');

  @override
  Future<void> escribir(String clave, String? valor) async {
    final sp = await SharedPreferences.getInstance();
    valor == null ? await sp.remove('erp.$clave') : await sp.setString('erp.$clave', valor);
  }

  Future<Map<String, dynamic>> _todas() async {
    final s = (await SharedPreferences.getInstance()).getString(_ops);
    return s == null ? {} : (jsonDecode(s) as Map).cast<String, dynamic>();
  }

  Future<void> _guardarTodas(Map<String, dynamic> m) async => (await SharedPreferences.getInstance()).setString(_ops, jsonEncode(m));

  @override
  Future<List<Operacion>> operaciones() async =>
      (await _todas()).values.map((j) => Operacion.fromJson((j as Map).cast<String, dynamic>())).toList()..sort((a, b) => a.fecha.compareTo(b.fecha));

  @override
  Future<void> guardarOperacion(Operacion op) async {
    final m = await _todas();
    m[op.uuid] = op.toJson();
    await _guardarTodas(m);
  }

  @override
  Future<void> borrarOperacion(String uuid) async {
    final m = await _todas();
    m.remove(uuid);
    await _guardarTodas(m);
  }
}
