import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../data/models.dart';
import '../state/app_state.dart';
import 'comun.dart';

/// Lo que se hizo en el teléfono y su estado con el servidor.
class PendientesScreen extends StatelessWidget {
  const PendientesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final ops = app.operaciones.reversed.toList();
    final u = app.ultimaSync?.toLocal();
    return Scaffold(
      appBar: AppBar(title: const Text('Pendientes'), actions: [
        PopupMenuButton<String>(
          onSelected: (v) async {
            if (v != 'salir') return;
            if (app.porEnviar > 0) {
              avisar(context, 'Antes de salir manda las ${app.porEnviar} operaciones pendientes');
              return;
            }
            await app.salir();
          },
          itemBuilder: (_) => const [PopupMenuItem(value: 'salir', child: Text('Cerrar sesión'))],
        ),
      ]),
      body: Column(children: [
        const BarraEstado(),
        ListTile(
          title: Text(app.arranque?.nombreUsuario ?? ''),
          subtitle: Text('${app.servidor}\nÚltimo envío: ${u == null ? 'nunca' : '${u.day}/${u.month} ${u.hour}:${u.minute.toString().padLeft(2, '0')}'}'),
          isThreeLine: true,
          trailing: FilledButton.tonal(onPressed: app.ocupado ? null : () => app.actualizar(), child: const Text('Mandar ahora')),
        ),
        const Divider(height: 1),
        Expanded(
          child: ops.isEmpty
              ? const Center(child: Text('Nada por mandar'))
              : ListView.separated(
                  itemCount: ops.length,
                  separatorBuilder: (_, _) => const Divider(height: 1),
                  itemBuilder: (_, i) => _Renglon(op: ops[i]),
                ),
        ),
      ]),
    );
  }
}

class _Renglon extends StatelessWidget {
  final Operacion op;
  const _Renglon({required this.op});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final f = op.fecha.toLocal();
    final hora = '${f.hour}:${f.minute.toString().padLeft(2, '0')}';
    final (icono, color, estado) = switch (op.estado) {
      EstadoOperacion.aplicada => (Icons.cloud_done, Colors.green.shade700, 'Enviada${op.folio != null ? ' · ${op.folio}' : ''}'),
      EstadoOperacion.rechazada => (Icons.error, cs.error, 'Rechazada'),
      EstadoOperacion.pendiente => (Icons.cloud_upload_outlined, cs.tertiary, op.intentos > 0 ? 'Por mandar (${op.intentos} intentos)' : 'Por mandar'),
    };
    return ListTile(
      leading: Icon(icono, color: color, semanticLabel: estado),
      title: Text(op.descripcion),
      subtitle: Text([hora, estado, if (op.mensaje != null) op.mensaje!].join(' · ')),
      trailing: op.estado == EstadoOperacion.rechazada
          ? IconButton(
              tooltip: 'Quitar de la lista',
              icon: const Icon(Icons.delete_outline),
              onPressed: () => context.read<AppState>().descartar(op),
            )
          : null,
    );
  }
}
