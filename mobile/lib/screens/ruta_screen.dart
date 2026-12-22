import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../data/models.dart';
import '../state/app_state.dart';
import 'comun.dart';
import 'parada_screen.dart';

/// Chofer: sus rutas cargadas y las paradas en orden.
class RutaScreen extends StatelessWidget {
  const RutaScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final rutas = app.arranque?.rutas ?? const <Ruta>[];
    return Scaffold(
      appBar: AppBar(title: const Text('Mi ruta'), actions: const [BotonActualizar()]),
      body: Column(
        children: [
          const BarraEstado(),
          Expanded(
            child: RefreshIndicator(
              onRefresh: app.actualizar,
              child: rutas.isEmpty
                  ? ListView(children: const [
                      Padding(
                        padding: EdgeInsets.all(32),
                        child: Text('No tienes rutas cargadas.\nCuando la oficina cargue tu camioneta, desliza hacia abajo para descargarla.', textAlign: TextAlign.center),
                      ),
                    ])
                  : ListView(
                      children: [
                        for (final r in rutas) ...[
                          _Encabezado(ruta: r),
                          for (final p in r.paradas) _TarjetaParada(ruta: r, parada: p),
                        ],
                        const SizedBox(height: 24),
                      ],
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Encabezado extends StatelessWidget {
  final Ruta ruta;
  const _Encabezado({required this.ruta});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final hechas = ruta.paradas.where((p) => app.estadoParada(p) != 'PENDIENTE').length;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
      child: Row(
        children: [
          Expanded(child: Text(ruta.nombre, style: Theme.of(context).textTheme.titleMedium)),
          Text('$hechas de ${ruta.paradas.length}'),
        ],
      ),
    );
  }
}

class _TarjetaParada extends StatelessWidget {
  final Ruta ruta;
  final Parada parada;
  const _TarjetaParada({required this.ruta, required this.parada});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final estado = app.estadoParada(parada);
    final op = app.operacionDeParada(parada.id);
    final cs = Theme.of(context).colorScheme;
    final (icono, color, etiqueta) = switch (estado) {
      'ENTREGADO' => (Icons.check_circle, Colors.green.shade700, 'Entregada'),
      'ENTREGADO_PARCIAL' => (Icons.check_circle_outline, Colors.green.shade700, 'Entregada en parte'),
      'NO_ENTREGADO' => (Icons.cancel, cs.error, 'No entregada'),
      _ => (Icons.radio_button_unchecked, cs.outline, 'Pendiente'),
    };
    final porMandar = op != null && op.estado == EstadoOperacion.pendiente;
    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      child: ListTile(
        leading: Icon(icono, color: color, semanticLabel: etiqueta),
        title: Text('${parada.secuencia}. ${parada.cliente.nombre}'),
        subtitle: Text([
          if (parada.cliente.direccion != null) parada.cliente.direccion!,
          '${parada.lineas.length} productos · ${dinero(parada.importe(const {}))}',
          if (porMandar) '$etiqueta · por mandar',
        ].join('\n')),
        isThreeLine: true,
        trailing: estado == 'PENDIENTE' ? const Icon(Icons.chevron_right) : null,
        onTap: estado == 'PENDIENTE' && parada.lineas.isNotEmpty
            ? () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => ParadaScreen(ruta: ruta, parada: parada)))
            : null,
      ),
    );
  }
}
