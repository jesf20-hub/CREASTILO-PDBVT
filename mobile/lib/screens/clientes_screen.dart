import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../data/models.dart';
import '../state/app_state.dart';
import 'comun.dart';
import 'pedido_screen.dart';

/// Vendedor: clientes que tocan hoy primero, luego el resto de la cartera.
class ClientesScreen extends StatefulWidget {
  const ClientesScreen({super.key});
  @override
  State<ClientesScreen> createState() => _ClientesScreenState();
}

class _ClientesScreenState extends State<ClientesScreen> {
  String _busca = '';

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final a = app.arranque;
    final hoy = a?.agendaHoy.toSet() ?? <int>{};
    final todos = (a?.clientes ?? const <Cliente>[])
        .where((c) => _busca.isEmpty || c.nombre.toLowerCase().contains(_busca.toLowerCase()))
        .toList()
      ..sort((x, y) => (hoy.contains(x.id) ? 0 : 1).compareTo(hoy.contains(y.id) ? 0 : 1));
    return Scaffold(
      appBar: AppBar(title: const Text('Clientes'), actions: const [BotonActualizar()]),
      body: Column(children: [
        const BarraEstado(),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
          child: TextField(
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Buscar cliente', border: OutlineInputBorder(), isDense: true),
            onChanged: (v) => setState(() => _busca = v),
          ),
        ),
        if (a != null && !a.carteraAsignada)
          const Padding(padding: EdgeInsets.symmetric(horizontal: 16), child: Text('No tienes cartera asignada: se muestran todos los clientes.', style: TextStyle(fontSize: 12))),
        Expanded(
          child: RefreshIndicator(
            onRefresh: app.actualizar,
            child: ListView.builder(
              itemCount: todos.length,
              itemBuilder: (_, i) {
                final c = todos[i];
                final hechas = app.deCliente(c.id);
                final tocaHoy = hoy.contains(c.id);
                return ListTile(
                  leading: Icon(
                    hechas.any((o) => o.tipo == 'PEDIDO') ? Icons.shopping_cart_checkout : hechas.isNotEmpty ? Icons.event_busy : tocaHoy ? Icons.today : Icons.storefront_outlined,
                    semanticLabel: tocaHoy ? 'Toca hoy' : null,
                  ),
                  title: Text(c.nombre),
                  subtitle: Text([
                    if (tocaHoy) 'Toca hoy',
                    if (c.direccion != null) c.direccion!,
                    for (final o in hechas) o.tipo == 'PEDIDO' ? 'Pedido ${o.folio ?? '(por mandar)'}' : 'Visitado sin venta',
                  ].join(' · ')),
                  onTap: () => _acciones(context, c),
                );
              },
            ),
          ),
        ),
      ]),
    );
  }

  Future<void> _acciones(BuildContext context, Cliente c) async {
    final app = context.read<AppState>();
    final r = await showModalBottomSheet<String>(
      context: context,
      builder: (s) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(title: Text(c.nombre), subtitle: c.telefono != null ? Text('Tel. ${c.telefono}') : null),
          ListTile(leading: const Icon(Icons.add_shopping_cart), title: const Text('Levantar pedido'), onTap: () => Navigator.of(s).pop('pedido')),
          if (app.arranque?.visitas == true)
            ListTile(leading: const Icon(Icons.event_busy), title: const Text('No compró (visita sin venta)'), onTap: () => Navigator.of(s).pop('visita')),
        ]),
      ),
    );
    if (!context.mounted) return;
    if (r == 'pedido') {
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => PedidoScreen(cliente: c)));
    } else if (r == 'visita') {
      final motivos = app.arranque?.motivosDe('VISITA') ?? const <Motivo>[];
      final m = await showModalBottomSheet<Motivo>(
        context: context,
        builder: (s) => SafeArea(
          child: ListView(shrinkWrap: true, children: [
            const ListTile(title: Text('¿Por qué no compró?')),
            if (motivos.isEmpty) const ListTile(title: Text('No hay motivos dados de alta en la oficina')),
            for (final x in motivos) ListTile(title: Text(x.descripcion), onTap: () => Navigator.of(s).pop(x)),
          ]),
        ),
      );
      if (m == null) return;
      await app.registrar('VISITA', {'clienteId': c.id, 'motivoId': m.id}, 'Visita a ${c.nombre} · ${m.descripcion}');
      if (context.mounted) avisar(context, 'Visita guardada');
    }
  }
}
