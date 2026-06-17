import 'dart:convert';
import 'package:sqflite/sqflite.dart';
import 'package:path/path.dart';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'api_service.dart';

enum SyncStatus { online, offline, syncing, error }

class PendingSale {
  final int? localId;
  final String data;
  final String createdAt;
  final int attemptCount;

  PendingSale({
    this.localId,
    required this.data,
    required this.createdAt,
    this.attemptCount = 0,
  });

  Map<String, dynamic> toMap() => {
    if (localId != null) 'id': localId,
    'data': data,
    'created_at': createdAt,
    'attempt_count': attemptCount,
  };

  factory PendingSale.fromMap(Map<String, dynamic> map) => PendingSale(
    localId: map['id'],
    data: map['data'],
    createdAt: map['created_at'],
    attemptCount: map['attempt_count'] ?? 0,
  );
}

class SyncService {
  static final SyncService _instance = SyncService._internal();
  factory SyncService() => _instance;
  SyncService._internal();

  Database? _db;
  SyncStatus _status = SyncStatus.online;
  int _pendingCount = 0;
  bool _isInitialized = false;

  SyncStatus get status => _status;
  int get pendingCount => _pendingCount;
  bool get isOnline => _status == SyncStatus.online || _status == SyncStatus.syncing;

  Future<void> init() async {
    if (_isInitialized) return;
    final dbPath = await getDatabasesPath();
    _db = await openDatabase(
      join(dbPath, 'erp_sync_queue.db'),
      version: 1,
      onCreate: (db, version) async {
        await db.execute('''
          CREATE TABLE pending_sales (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            data TEXT NOT NULL,
            created_at TEXT NOT NULL,
            attempt_count INTEGER DEFAULT 0,
            last_attempt TEXT
          )
        ''');
      },
    );
    _isInitialized = true;
    await _updatePendingCount();
    _listenConnectivity();
  }

  void _listenConnectivity() {
    Connectivity().onConnectivityChanged.listen((result) async {
      if (result.contains(ConnectivityResult.none)) {
        _status = SyncStatus.offline;
      } else {
        _status = SyncStatus.online;
        await _trySync();
      }
    });
  }

  Future<bool> checkConnectivity() async {
    final result = await Connectivity().checkConnectivity();
    final connected = !result.contains(ConnectivityResult.none);
    _status = connected ? SyncStatus.online : SyncStatus.offline;
    return connected;
  }

  Future<int> queueSale(Map<String, dynamic> saleData) async {
    if (_db == null) await init();
    final id = await _db!.insert('pending_sales', {
      'data': jsonEncode(saleData),
      'created_at': DateTime.now().toIso8601String(),
      'attempt_count': 0,
    });
    _pendingCount++;
    return id;
  }

  Future<int> _trySync() async {
    if (_db == null || _status == SyncStatus.syncing) return 0;
    _status = SyncStatus.syncing;
    int synced = 0;

    try {
      final pending = await _db!.query('pending_sales', orderBy: 'id ASC');
      for (final row in pending) {
        try {
          final sale = jsonDecode(row['data'] as String);
          await ApiService.post('/sales', sale);
          await _db!.delete('pending_sales', where: 'id = ?', whereArgs: [row['id']]);
          synced++;
          _pendingCount--;
        } catch (_) {
          await _db!.update('pending_sales', {
            'attempt_count': (row['attempt_count'] as int) + 1,
            'last_attempt': DateTime.now().toIso8601String(),
          }, where: 'id = ?', whereArgs: [row['id']]);
        }
      }
    } finally {
      _status = SyncStatus.online;
    }

    return synced;
  }

  Future<void> _updatePendingCount() async {
    if (_db == null) return;
    final result = await _db!.rawQuery('SELECT COUNT(*) as cnt FROM pending_sales');
    _pendingCount = Sqflite.firstIntValue(result) ?? 0;
  }

  Future<List<PendingSale>> getPendingSales() async {
    if (_db == null) return [];
    final rows = await _db!.query('pending_sales', orderBy: 'id ASC');
    return rows.map((r) => PendingSale.fromMap(r)).toList();
  }

  Future<void> forceSync() async {
    await checkConnectivity();
    if (isOnline) {
      await _trySync();
    }
  }

  Future<void> dispose() async {
    await _db?.close();
    _db = null;
    _isInitialized = false;
  }
}
