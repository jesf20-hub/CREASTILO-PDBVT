import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../providers/inventory_provider.dart';

class InventoryScreen extends StatefulWidget {
  const InventoryScreen({super.key});

  @override
  State<InventoryScreen> createState() => _InventoryScreenState();
}

class _InventoryScreenState extends State<InventoryScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      context.read<InventoryProvider>().loadInventory();
    });
  }

  @override
  Widget build(BuildContext context) {
    final inv = context.watch<InventoryProvider>();

    return Scaffold(
      appBar: AppBar(title: const Text('Inventario')),
      body: inv.isLoading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: () => inv.loadInventory(),
              child: ListView.builder(
                itemCount: inv.items.length,
                itemBuilder: (_, i) {
                  final item = inv.items[i];
                  return ListTile(
                    title: Text(item.descripcionCorta, maxLines: 1, overflow: TextOverflow.ellipsis),
                    subtitle: Text('Código: ${item.codigoInterno}'),
                    trailing: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text('${item.existenciaActual.toStringAsFixed(0)} uds',
                          style: TextStyle(
                            fontWeight: FontWeight.bold,
                            color: item.existenciaActual <= 5 ? Colors.red : Colors.green,
                          )),
                        Text('\$${item.precioMenudeo.toStringAsFixed(2)}', style: const TextStyle(fontSize: 12)),
                      ],
                    ),
                  );
                },
              ),
            ),
    );
  }
}
