import 'dart:convert';
import 'models.dart';

/// Dónde guarda el celular lo descargado y lo que falta mandar. Todo sobrevive a que
/// se cierre la app o se apague el teléfono.
abstract class Store {
  Future<String?> leer(String clave);
  Future<void> escribir(String clave, String? valor);
  Future<List<Operacion>> operaciones();
  Future<void> guardarOperacion(Operacion op);
  Future<void> borrarOperacion(String uuid);

  Future<Map<String, dynamic>?> leerJson(String clave) async {
    final s = await leer(clave);
    return s == null ? null : (jsonDecode(s) as Map).cast<String, dynamic>();
  }

  Future<void> escribirJson(String clave, Map<String, dynamic>? valor) => escribir(clave, valor == null ? null : jsonEncode(valor));
}

/// Para pruebas.
class MemoryStore extends Store {
  final Map<String, String> kv = {};
  final Map<String, Operacion> ops = {};

  @override
  Future<String?> leer(String clave) async => kv[clave];
  @override
  Future<void> escribir(String clave, String? valor) async => valor == null ? kv.remove(clave) : kv[clave] = valor;
  @override
  Future<List<Operacion>> operaciones() async =>
      ops.values.map((o) => Operacion.fromJson(jsonDecode(jsonEncode(o.toJson())))).toList()..sort((a, b) => a.fecha.compareTo(b.fecha));
  @override
  Future<void> guardarOperacion(Operacion op) async => ops[op.uuid] = Operacion.fromJson(jsonDecode(jsonEncode(op.toJson())));
  @override
  Future<void> borrarOperacion(String uuid) async => ops.remove(uuid);
}
