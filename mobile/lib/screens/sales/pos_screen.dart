import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../providers/sales_provider.dart';
import '../../providers/sync_provider.dart';
import '../../services/api_service.dart';
import '../../models/product.dart';
import '../../pages/scanner_page.dart';
import '../../widgets/signature_pad.dart';

class POSScreen extends StatefulWidget {
  const POSScreen({super.key});

  @override
  State<POSScreen> createState() => _POSScreenState();
}

class _POSScreenState extends State<POSScreen> {
  final _searchCtrl = TextEditingController();
  List<Product> _searchResults = [];
  bool _isSearching = false;

  Future<void> searchProducts(String query) async {
    if (query.length < 2) return;
    setState(() => _isSearching = true);
    try {
      final data = await ApiService.getList('/products', params: {'search': query, 'limit': '10'});
      _searchResults = data.map((j) => Product.fromJson(j)).toList();
    } finally {
      setState(() => _isSearching = false);
    }
  }

  Future<void> _openScanner() async {
    final result = await Navigator.of(context).push<Product>(
      MaterialPageRoute(builder: (_) => const ScannerPage()),
    );

    if (result != null && mounted) {
      context.read<SalesProvider>().addToCart(result);
      _searchResults.clear();
      _searchCtrl.clear();
    }
  }

  Future<void> _checkout(SalesProvider sales) async {
    final signatureReady = await SignatureCaptureDialog.show(context);

    if (signatureReady == null && mounted) return;

    if (mounted) {
      context.read<SalesProvider>().setSignature(signatureReady);
      context.read<SalesProvider>().submitSale(1);
    }
  }

  Widget _buildSyncBadge(SyncProvider sync) {
    if (sync.pendingCount == 0) return const SizedBox.shrink();

    return GestureDetector(
      onTap: sync.isOnline ? () => sync.forceSync() : null,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          color: sync.isOnline ? Colors.orange : Colors.red.shade100,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              sync.isOnline ? Icons.sync : Icons.cloud_off,
              size: 14,
              color: sync.isOnline ? Colors.white : Colors.red,
            ),
            const SizedBox(width: 4),
            Text(
              '${sync.pendingCount} pend.',
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.bold,
                color: sync.isOnline ? Colors.white : Colors.red,
              ),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final sales = context.watch<SalesProvider>();
    final sync = context.watch<SyncProvider>();

    return Scaffold(
      appBar: AppBar(
        title: const Text('Punto de Venta'),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: _buildSyncBadge(sync),
          ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(12),
            child: TextField(
              controller: _searchCtrl,
              decoration: InputDecoration(
                hintText: 'Buscar producto o escanear código...',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: IconButton(
                  icon: const Icon(Icons.qr_code_scanner),
                  onPressed: _openScanner,
                  tooltip: 'Escanear código de barras',
                ),
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
              ),
              onChanged: searchProducts,
            ),
          ),
          if (_isSearching)
            const LinearProgressIndicator()
          else if (_searchResults.isNotEmpty)
            SizedBox(
              height: 120,
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                itemCount: _searchResults.length,
                itemBuilder: (_, i) => Card(
                  child: InkWell(
                    onTap: () { sales.addToCart(_searchResults[i]); _searchCtrl.clear(); _searchResults.clear(); },
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        children: [
                          Text(_searchResults[i].descripcionCorta, style: const TextStyle(fontSize: 12)),
                          const Spacer(),
                          Text('\$${_searchResults[i].precioMenudeo.toStringAsFixed(2)}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          Expanded(
            child: sales.cart.isEmpty
              ? const Center(child: Text('Carrito vacío', style: TextStyle(color: Colors.grey)))
              : ListView.builder(
                  itemCount: sales.cart.length,
                  itemBuilder: (_, i) => ListTile(
                    title: Text(sales.cart[i].descripcionCorta),
                    trailing: Text('\$${sales.cart[i].precioMenudeo.toStringAsFixed(2)}'),
                    leading: IconButton(
                      icon: const Icon(Icons.remove_circle, color: Colors.red),
                      onPressed: () => sales.removeFromCart(i),
                    ),
                  ),
                ),
          ),
          if (sales.errorMessage != null)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
              child: Card(
                color: Theme.of(context).colorScheme.errorContainer,
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Row(
                    children: [
                      Icon(Icons.error_outline, color: Theme.of(context).colorScheme.error),
                      const SizedBox(width: 8),
                      Expanded(child: Text(sales.errorMessage!, style: TextStyle(color: Theme.of(context).colorScheme.error, fontSize: 13))),
                      IconButton(
                        icon: const Icon(Icons.close, size: 18),
                        onPressed: () => sales.clearError(),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Row(
                          children: [
                            Text('${sales.cartCount} artículos', style: Theme.of(context).textTheme.titleSmall),
                            if (sales.pendingSyncCount > 0) ...[
                              const SizedBox(width: 8),
                              Icon(Icons.cloud_off, size: 14, color: Colors.grey.shade500),
                              const SizedBox(width: 2),
                              Text('${sales.pendingSyncCount} pend.', style: TextStyle(fontSize: 11, color: Colors.grey.shade500)),
                            ],
                          ],
                        ),
                        Text('\$${sales.total.toStringAsFixed(2)}', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold)),
                      ],
                    ),
                  ),
                  FilledButton.icon(
                    onPressed: sales.cart.isEmpty || sales.isLoading ? null : () => _checkout(sales),
                    icon: sales.isLoading
                        ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                        : const Icon(Icons.shopping_cart_checkout),
                    label: Text(sales.isLoading ? 'Procesando...' : 'Cobrar'),
                    style: FilledButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 16)),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
