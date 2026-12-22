import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../data/models.dart';
import '../state/app_state.dart';
import 'comun.dart';

/// Pedido del vendedor. El precio que se ve es de referencia: el definitivo lo pone la
/// oficina con la lista de precios del cliente al recibir el pedido.
class PedidoScreen extends StatefulWidget {
  final Cliente cliente;
  const PedidoScreen({super.key, required this.cliente});
  @override
  State<PedidoScreen> createState() => _PedidoScreenState();
}

class _PedidoScreenState extends State<PedidoScreen> {
  final Map<int, double> _cant = {};
  final _notas = TextEditingController();
  String _busca = '';
  bool _guardando = false;

  double _total(Arranque a) {
    var s = 0.0;
    _cant.forEach((id, q) {
      final p = a.producto(id);
      if (p != null) s += q * p.precio * (1 + p.ivaTasa / 100);
    });
    return s;
  }

  Future<void> _pedirCantidad(Producto p) async {
    final ctl = TextEditingController(text: _cant[p.id] == null ? '' : cantidad(_cant[p.id]!));
    final v = await showDialog<double>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(p.nombre),
        content: TextField(
          controller: ctl,
          autofocus: true,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: InputDecoration(labelText: p.ventaPorPeso ? 'Kilos' : 'Cantidad', suffixText: p.unidad),
          onSubmitted: (s) => Navigator.of(c).pop(leerCantidad(s) ?? -1),
        ),
        actions: [
          if (_cant.containsKey(p.id)) TextButton(onPressed: () => Navigator.of(c).pop(0), child: const Text('Quitar')),
          TextButton(onPressed: () => Navigator.of(c).pop(), child: const Text('Cancelar')),
          FilledButton(onPressed: () => Navigator.of(c).pop(leerCantidad(ctl.text) ?? -1), child: const Text('Listo')),
        ],
      ),
    );
    if (v == null) return;
    if (v < 0) return mounted ? avisar(context, 'Escribe una cantidad') : null;
    setState(() => v == 0 ? _cant.remove(p.id) : _cant[p.id] = double.parse(v.toStringAsFixed(3)));
  }

  Future<void> _guardar(Arranque a) async {
    if (_cant.isEmpty) return avisar(context, 'Agrega productos');
    setState(() => _guardando = true);
    await context.read<AppState>().registrar('PEDIDO', {
      'clienteId': widget.cliente.id,
      'items': [for (final e in _cant.entries) {'productoId': e.key, 'cantidad': e.value}],
      if (_notas.text.trim().isNotEmpty) 'observaciones': _notas.text.trim(),
    }, 'Pedido de ${widget.cliente.nombre} · ${_cant.length} productos');
    if (!mounted) return;
    avisar(context, 'Pedido guardado');
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final a = context.watch<AppState>().arranque;
    if (a == null) return const Scaffold(body: Center(child: Text('Descarga el catálogo primero')));
    final lista = a.productos.where((p) => p.coincide(_busca)).take(200).toList();
    return Scaffold(
      appBar: AppBar(title: Text(widget.cliente.nombre)),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: TextField(
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Producto o código', border: OutlineInputBorder(), isDense: true),
            onChanged: (v) => setState(() => _busca = v),
          ),
        ),
        Expanded(
          child: ListView.builder(
            itemCount: lista.length,
            itemBuilder: (_, i) {
              final p = lista[i];
              final q = _cant[p.id];
              return ListTile(
                title: Text(p.nombre),
                subtitle: Text('${p.codigo} · ${dinero(p.precio)}${p.unidad != null ? ' / ${p.unidad}' : ''}'),
                trailing: q == null
                    ? const Icon(Icons.add_circle_outline)
                    : Chip(label: Text(cantidad(q))),
                onTap: () => _pedirCantidad(p),
              );
            },
          ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              TextField(controller: _notas, decoration: const InputDecoration(labelText: 'Notas (opcional)', border: OutlineInputBorder(), isDense: true)),
              const SizedBox(height: 8),
              Text('${_cant.length} productos · aprox. ${dinero(_total(a))}', textAlign: TextAlign.center),
              const SizedBox(height: 8),
              FilledButton(onPressed: _guardando || _cant.isEmpty ? null : () => _guardar(a), child: const Padding(padding: EdgeInsets.all(12), child: Text('Guardar pedido'))),
            ]),
          ),
        ),
      ]),
    );
  }
}
