import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../services/sync_service.dart';
import '../models/product.dart';

class SalesProvider extends ChangeNotifier {
  final SyncService _sync = SyncService();
  List<Product> _cart = [];
  bool _isLoading = false;
  String? _lastSignatureBase64;
  String? _errorMessage;

  List<Product> get cart => _cart;
  bool get isLoading => _isLoading;
  String? get errorMessage => _errorMessage;
  String? get lastSignatureBase64 => _lastSignatureBase64;
  double get total => _cart.fold(0, (sum, item) => sum + item.precioMenudeo);
  int get cartCount => _cart.length;
  bool get isOnline => _sync.isOnline;
  int get pendingSyncCount => _sync.pendingCount;

  void addToCart(Product product) {
    _cart.add(product);
    _errorMessage = null;
    notifyListeners();
  }

  void removeFromCart(int index) {
    _cart.removeAt(index);
    notifyListeners();
  }

  void clearCart() {
    _cart.clear();
    _errorMessage = null;
    notifyListeners();
  }

  void setSignature(String? base64) {
    _lastSignatureBase64 = base64;
    notifyListeners();
  }

  void clearError() {
    _errorMessage = null;
    notifyListeners();
  }

  Map<String, dynamic> _buildSalePayload(int sucursalId) {
    final items = _cart.map((p) => {
      'productoId': p.id,
      'cantidad': 1,
      'precioUnitario': p.precioMenudeo,
      'descuento': 0,
    }).toList();

    return {
      'sucursalId': sucursalId,
      'tipoVenta': 'CONTADO',
      'items': items,
      'pagos': [{'metodoPago': 'EFECTIVO', 'monto': total}],
      if (_lastSignatureBase64 != null) 'firmaCliente': _lastSignatureBase64,
    };
  }

  Future<void> submitSale(int sucursalId) async {
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final payload = _buildSalePayload(sucursalId);
      final online = await _sync.checkConnectivity();

      if (online) {
        try {
          await ApiService.post('/sales', payload);
        } catch (e) {
          final sync = SyncService();
          await sync.queueSale(payload);
        }
      } else {
        final sync = SyncService();
        await sync.queueSale(payload);
      }

      _cart.clear();
      _lastSignatureBase64 = null;
    } catch (e) {
      _errorMessage = 'Error al procesar la venta: $e';
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }
}
