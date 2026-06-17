import 'package:flutter/material.dart';
import '../services/sync_service.dart';

class SyncProvider extends ChangeNotifier {
  final SyncService _sync = SyncService();
  bool _isInitialized = false;

  SyncStatus get status => _sync.status;
  int get pendingCount => _sync.pendingCount;
  bool get isOnline => _sync.isOnline;
  bool get hasPending => pendingCount > 0;

  Future<void> init() async {
    if (_isInitialized) return;
    await _sync.init();
    _isInitialized = true;
    notifyListeners();
  }

  Future<bool> queueSale(Map<String, dynamic> saleData) async {
    await _sync.queueSale(saleData);
    notifyListeners();
    return true;
  }

  Future<void> forceSync() async {
    await _sync.forceSync();
    notifyListeners();
  }

  Future<void> refreshStatus() async {
    await _sync.checkConnectivity();
    notifyListeners();
  }
}
