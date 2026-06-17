import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../models/product.dart';

class InventoryProvider extends ChangeNotifier {
  List<Product> _items = [];
  bool _isLoading = false;

  List<Product> get items => _items;
  bool get isLoading => _isLoading;

  Future<void> loadInventory({int? almacenId}) async {
    _isLoading = true;
    notifyListeners();
    try {
      final data = await ApiService.getList('/inventory', params: {
        if (almacenId != null) 'almacenId': almacenId.toString(),
        'limit': '50',
      });
      _items = data.map((j) => Product.fromJson(j['producto'] ?? {})..existenciaActual = (j['existenciaActual'] ?? 0).toDouble()).toList();
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }
}
