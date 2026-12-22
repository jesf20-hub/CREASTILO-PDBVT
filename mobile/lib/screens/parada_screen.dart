import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../data/models.dart';
import '../state/app_state.dart';
import 'comun.dart';

/// Atender una parada: entregar (todo o parte, contado o crédito) o no entregar.
class ParadaScreen extends StatefulWidget {
  final Ruta ruta;
  final Parada parada;
  const ParadaScreen({super.key, required this.ruta, required this.parada});
  @override
  State<ParadaScreen> createState() => _ParadaScreenState();
}

class _ParadaScreenState extends State<ParadaScreen> {
  late final Map<int, TextEditingController> _cant = {
    for (final l in widget.parada.lineas) l.pedidoDetalleId: TextEditingController(text: cantidad(l.enCamioneta)),
  };
  final _recibio = TextEditingController();
  final _efectivo = TextEditingController();
  String _tipo = 'CONTADO';
  bool _guardando = false;

  Map<int, double> get _entregado => {for (final e in _cant.entries) e.key: leerCantidad(e.value.text) ?? 0};

  String? _validar() {
    var algo = false;
    for (final l in widget.parada.lineas) {
      final v = _entregado[l.pedidoDetalleId]!;
      if (v < 0 || v > l.enCamioneta + 1e-6) return '${l.nombre}: en la camioneta van ${cantidad(l.enCamioneta)}';
      if (v > 0) algo = true;
    }
    if (!algo) return 'No hay nada que entregar: si el cliente no recibió, usa "No entregada"';
    return null;
  }

  Future<void> _entregar() async {
    final error = _validar();
    if (error != null) return avisar(context, error);
    final total = widget.parada.importe(_entregado);
    final pago = leerCantidad(_efectivo.text) ?? (_tipo == 'CONTADO' ? total : 0);
    if (_tipo == 'CONTADO' && pago + 0.005 < total) return avisar(context, 'De contado debe pagar ${dinero(total)}');
    setState(() => _guardando = true);
    final completo = widget.parada.lineas.every((l) => (_entregado[l.pedidoDetalleId]! - l.enCamioneta).abs() < 1e-6);
    await context.read<AppState>().registrar('ENTREGA', {
      'rutaId': widget.ruta.id,
      'paradaId': widget.parada.id,
      'tipoVenta': _tipo,
      if (!completo) 'items': [for (final e in _entregado.entries) {'pedidoDetalleId': e.key, 'cantidad': e.value}],
      if (pago > 0) 'pagos': [{'metodoPago': 'EFECTIVO', 'monto': double.parse(pago.toStringAsFixed(2))}],
      if (_recibio.text.trim().isNotEmpty) 'recibio': _recibio.text.trim(),
    }, 'Entrega a ${widget.parada.cliente.nombre} · ${dinero(total)}');
    if (!mounted) return;
    final cambio = pago - total;
    avisar(context, cambio > 0.005 ? 'Entrega guardada. Cambio: ${dinero(cambio)}' : 'Entrega guardada');
    Navigator.of(context).pop();
  }

  Future<void> _noEntregada() async {
    final app = context.read<AppState>();
    final motivos = app.arranque?.motivosDe('NO_ENTREGA') ?? const <Motivo>[];
    final elegido = await showModalBottomSheet<Motivo>(
      context: context,
      builder: (c) => SafeArea(
        child: ListView(shrinkWrap: true, children: [
          const ListTile(title: Text('¿Por qué no se entregó?')),
          if (motivos.isEmpty) const ListTile(title: Text('No hay motivos dados de alta en la oficina')),
          for (final m in motivos) ListTile(title: Text(m.descripcion), onTap: () => Navigator.of(c).pop(m)),
        ]),
      ),
    );
    if (elegido == null || !mounted) return;
    await app.registrar('NO_ENTREGA', {'rutaId': widget.ruta.id, 'paradaId': widget.parada.id, 'motivoId': elegido.id},
        'No entregado a ${widget.parada.cliente.nombre} · ${elegido.descripcion}');
    if (!mounted) return;
    avisar(context, 'Guardado como no entregado');
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.parada;
    final total = p.importe(_entregado);
    return Scaffold(
      appBar: AppBar(title: Text(p.cliente.nombre)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (p.cliente.direccion != null) Text(p.cliente.direccion!),
          if (p.cliente.telefono != null) Text('Tel. ${p.cliente.telefono}'),
          Text('Pedido ${p.pedidoFolio}', style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: 12),
          for (final l in p.lineas)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(children: [
                Expanded(child: Text('${l.nombre}\n${dinero(l.precio)} c/u · van ${cantidad(l.enCamioneta)}')),
                SizedBox(
                  width: 96,
                  child: TextField(
                    controller: _cant[l.pedidoDetalleId],
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    textAlign: TextAlign.right,
                    decoration: InputDecoration(labelText: 'Entrega', isDense: true, border: const OutlineInputBorder(), semanticCounterText: l.nombre),
                    onChanged: (_) => setState(() {}),
                  ),
                ),
              ]),
            ),
          const Divider(height: 32),
          Text('Total ${dinero(total)}', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 12),
          SegmentedButton<String>(
            segments: const [ButtonSegment(value: 'CONTADO', label: Text('Contado')), ButtonSegment(value: 'CREDITO', label: Text('Crédito'))],
            selected: {_tipo},
            onSelectionChanged: (s) => setState(() => _tipo = s.first),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _efectivo,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: InputDecoration(
              labelText: _tipo == 'CONTADO' ? 'Recibí en efectivo' : 'Abono en efectivo (opcional)',
              hintText: _tipo == 'CONTADO' ? total.toStringAsFixed(2) : '0.00',
              border: const OutlineInputBorder(),
            ),
            onChanged: (_) => setState(() {}),
          ),
          if (_tipo == 'CONTADO' && (leerCantidad(_efectivo.text) ?? 0) > total)
            Padding(padding: const EdgeInsets.only(top: 6), child: Text('Cambio: ${dinero((leerCantidad(_efectivo.text) ?? 0) - total)}')),
          if (_tipo == 'CREDITO')
            const Padding(padding: EdgeInsets.only(top: 6), child: Text('Si pasa del límite de crédito, la oficina tendrá que autorizarla.', style: TextStyle(fontSize: 12))),
          const SizedBox(height: 12),
          TextField(controller: _recibio, decoration: const InputDecoration(labelText: 'Recibió (nombre)', border: OutlineInputBorder())),
          const SizedBox(height: 20),
          FilledButton.icon(onPressed: _guardando ? null : _entregar, icon: const Icon(Icons.check), label: const Padding(padding: EdgeInsets.all(12), child: Text('Entregar'))),
          const SizedBox(height: 8),
          OutlinedButton.icon(onPressed: _guardando ? null : _noEntregada, icon: const Icon(Icons.close), label: const Text('No entregada')),
        ],
      ),
    );
  }
}
