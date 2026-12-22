import 'dart:convert';
import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';
import 'models.dart';
import 'store.dart';

/// Almacén del teléfono (Android / iOS): SQLite.
class SqliteStore extends Store {
  Database? _db;

  Future<Database> get _base async {
    if (_db != null) return _db!;
    _db = await openDatabase(
      p.join(await getDatabasesPath(), 'erp_movil.db'),
      version: 1,
      onCreate: (db, _) async {
        await db.execute('CREATE TABLE kv (clave TEXT PRIMARY KEY, valor TEXT NOT NULL)');
        await db.execute('CREATE TABLE operaciones (uuid TEXT PRIMARY KEY, fecha TEXT NOT NULL, json TEXT NOT NULL)');
      },
    );
    return _db!;
  }

  @override
  Future<String?> leer(String clave) async {
    final r = await (await _base).query('kv', where: 'clave = ?', whereArgs: [clave]);
    return r.isEmpty ? null : r.first['valor'] as String;
  }

  @override
  Future<void> escribir(String clave, String? valor) async {
    final db = await _base;
    if (valor == null) {
      await db.delete('kv', where: 'clave = ?', whereArgs: [clave]);
    } else {
      await db.insert('kv', {'clave': clave, 'valor': valor}, conflictAlgorithm: ConflictAlgorithm.replace);
    }
  }

  @override
  Future<List<Operacion>> operaciones() async {
    final r = await (await _base).query('operaciones', orderBy: 'fecha ASC');
    return r.map((x) => Operacion.fromJson((jsonDecode(x['json'] as String) as Map).cast<String, dynamic>())).toList();
  }

  @override
  Future<void> guardarOperacion(Operacion op) async {
    await (await _base).insert('operaciones', {'uuid': op.uuid, 'fecha': op.fecha.toIso8601String(), 'json': jsonEncode(op.toJson())},
        conflictAlgorithm: ConflictAlgorithm.replace);
  }

  @override
  Future<void> borrarOperacion(String uuid) async {
    await (await _base).delete('operaciones', where: 'uuid = ?', whereArgs: [uuid]);
  }
}
