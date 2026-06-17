import 'package:flutter/material.dart';
import 'package:flutter_barcode_scanner/flutter_barcode_scanner.dart';
import '../services/api_service.dart';
import '../models/product.dart';

class ScannerPage extends StatefulWidget {
  const ScannerPage({super.key});

  @override
  State<ScannerPage> createState() => _ScannerPageState();
}

class _ScannerPageState extends State<ScannerPage> {
  String? _lastScanned;
  Product? _foundProduct;
  bool _isLoading = false;
  String? _error;

  Future<void> _scanBarcode() async {
    try {
      final barcode = await FlutterBarcodeScanner.scanBarcode(
        '#2563EB',
        'Cancelar',
        true,
        ScanMode.BARCODE,
      );

      if (barcode == '-1' || barcode.isEmpty) return;
      if (mounted) {
        setState(() {
          _lastScanned = barcode;
          _error = null;
        });
      }
      await _searchByBarcode(barcode);
    } catch (e) {
      if (mounted) {
        setState(() => _error = 'Error al escanear: $e');
      }
    }
  }

  Future<void> _searchByBarcode(String barcode) async {
    if (!mounted) return;
    setState(() {
      _isLoading = true;
      _foundProduct = null;
    });

    try {
      final data = await ApiService.getList('/products', params: {'codigoBarras': barcode, 'limit': '1'});
      if (!mounted) return;

      if (data.isNotEmpty) {
        _foundProduct = Product.fromJson(data.first);
      } else {
        _error = 'No se encontró producto con código: $barcode';
      }
    } catch (e) {
      if (mounted) {
        _error = 'Error al buscar producto: $e';
      }
    } finally {
      if (mounted) {
        setState(() => _isLoading = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Escanear Código'),
        actions: [
          if (_foundProduct != null)
            IconButton(
              icon: const Icon(Icons.check),
              tooltip: 'Agregar y volver',
              onPressed: () => Navigator.of(context).pop(_foundProduct),
            ),
        ],
      ),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.qr_code_scanner, size: 80, color: Theme.of(context).colorScheme.primary),
              const SizedBox(height: 16),
              Text('Escanea el código de barras', style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 8),
              Text('Acerca el código a la cámara', style: Theme.of(context).textTheme.bodySmall?.copyWith(color: Colors.grey)),
              const SizedBox(height: 32),
              SizedBox(
                width: double.infinity,
                height: 48,
                child: FilledButton.icon(
                  icon: const Icon(Icons.camera_alt),
                  label: const Text('Escanear'),
                  onPressed: _isLoading ? null : _scanBarcode,
                ),
              ),
              const SizedBox(height: 24),
              if (_isLoading)
                const CircularProgressIndicator(),
              if (_error != null && !_isLoading)
                Card(
                  color: Theme.of(context).colorScheme.errorContainer,
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Row(
                      children: [
                        Icon(Icons.error_outline, color: Theme.of(context).colorScheme.error),
                        const SizedBox(width: 12),
                        Expanded(child: Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error))),
                      ],
                    ),
                  ),
                ),
              if (_foundProduct != null && !_isLoading)
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      children: [
                        ListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text(_foundProduct!.descripcionCorta, style: const TextStyle(fontWeight: FontWeight.bold)),
                          subtitle: Text('Código: ${_foundProduct!.codigoBarras ?? _foundProduct!.codigoInterno}'),
                          trailing: Text('\$${_foundProduct!.precioMenudeo.toStringAsFixed(2)}', style: Theme.of(context).textTheme.titleMedium),
                        ),
                        const SizedBox(height: 8),
                        SizedBox(
                          width: double.infinity,
                          height: 44,
                          child: FilledButton.icon(
                            icon: const Icon(Icons.add_shopping_cart),
                            label: const Text('Agregar al Carrito'),
                            onPressed: () => Navigator.of(context).pop(_foundProduct),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              if (_lastScanned != null && !_isLoading && _foundProduct == null && _error == null)
                Padding(
                  padding: const EdgeInsets.only(top: 16),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Icon(Icons.barcode_reader, size: 20, color: Colors.grey),
                      const SizedBox(width: 8),
                      Text('Último escaneo: $_lastScanned', style: const TextStyle(color: Colors.grey, fontFamily: 'monospace')),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
