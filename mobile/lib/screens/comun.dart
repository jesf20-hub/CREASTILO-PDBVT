import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../state/app_state.dart';

/// Franja con el estado de la conexión y lo que falta mandar.
class BarraEstado extends StatelessWidget {
  const BarraEstado({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final cs = Theme.of(context).colorScheme;
    String texto;
    Color fondo;
    if (app.aviso != null) {
      texto = app.aviso!;
      fondo = cs.errorContainer;
    } else if (app.porEnviar > 0) {
      texto = '${app.porEnviar} por mandar · se envían solas cuando hay señal';
      fondo = cs.tertiaryContainer;
    } else if (app.rechazadas > 0) {
      texto = '${app.rechazadas} rechazadas: revisa Pendientes';
      fondo = cs.errorContainer;
    } else {
      return const SizedBox.shrink();
    }
    return Semantics(
      liveRegion: true,
      child: Container(
        width: double.infinity,
        color: fondo,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        child: Text(texto, style: const TextStyle(fontSize: 13)),
      ),
    );
  }
}

/// Botón de actualizar para la barra de arriba.
class BotonActualizar extends StatelessWidget {
  const BotonActualizar({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    if (app.ocupado) {
      return const Padding(padding: EdgeInsets.all(16), child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)));
    }
    return IconButton(tooltip: 'Mandar y descargar', icon: const Icon(Icons.sync), onPressed: () => app.actualizar());
  }
}

void avisar(BuildContext context, String texto) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(texto)));
}

/// Cantidad escrita con punto o coma.
double? leerCantidad(String s) {
  final v = double.tryParse(s.trim().replaceAll(',', '.'));
  return v == null || v.isNaN ? null : v;
}
