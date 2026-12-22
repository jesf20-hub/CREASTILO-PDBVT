import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'data/prefs_store.dart';
import 'data/sqlite_store.dart';
import 'data/store.dart';
import 'screens/clientes_screen.dart';
import 'screens/login_screen.dart';
import 'screens/pendientes_screen.dart';
import 'screens/ruta_screen.dart';
import 'state/app_state.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final Store store = kIsWeb ? PrefsStore() : SqliteStore();
  runApp(ErpMovil(state: AppState(store)..iniciar()));
}

class ErpMovil extends StatelessWidget {
  final AppState state;
  const ErpMovil({super.key, required this.state});

  @override
  Widget build(BuildContext context) {
    const semilla = Color(0xFF2563EB);
    return ChangeNotifierProvider.value(
      value: state,
      child: MaterialApp(
        title: 'ERP Abarrotes',
        debugShowCheckedModeBanner: false,
        theme: ThemeData(colorSchemeSeed: semilla, useMaterial3: true),
        darkTheme: ThemeData(colorSchemeSeed: semilla, useMaterial3: true, brightness: Brightness.dark),
        home: const Inicio(),
      ),
    );
  }
}

class Inicio extends StatelessWidget {
  const Inicio({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    if (app.cargando) return const Scaffold(body: Center(child: CircularProgressIndicator()));
    if (!app.conSesion) return const LoginScreen();
    if (app.arranque == null) {
      return Scaffold(
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(32),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Text(app.aviso ?? 'Descargando tu trabajo del día…', textAlign: TextAlign.center),
              const SizedBox(height: 16),
              app.ocupado ? const CircularProgressIndicator() : FilledButton(onPressed: app.actualizar, child: const Text('Reintentar')),
              TextButton(onPressed: app.salir, child: const Text('Cambiar de usuario')),
            ]),
          ),
        ),
      );
    }
    return const Principal();
  }
}

class Principal extends StatefulWidget {
  const Principal({super.key});
  @override
  State<Principal> createState() => _PrincipalState();
}

class _PrincipalState extends State<Principal> {
  int _i = 0;

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final a = app.arranque!;
    final pantallas = <(Widget, NavigationDestination)>[
      if (a.chofer) (const RutaScreen(), const NavigationDestination(icon: Icon(Icons.local_shipping_outlined), label: 'Ruta')),
      if (a.vendedor) (const ClientesScreen(), const NavigationDestination(icon: Icon(Icons.storefront_outlined), label: 'Clientes')),
      (
        const PendientesScreen(),
        NavigationDestination(
          icon: Badge(isLabelVisible: app.porEnviar + app.rechazadas > 0, label: Text('${app.porEnviar + app.rechazadas}'), child: const Icon(Icons.cloud_sync_outlined)),
          label: 'Pendientes',
        ),
      ),
    ];
    if (!a.chofer && !a.vendedor) {
      return Scaffold(
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(32),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              const Text('Tu usuario no es chofer ni vendedor.\nPide en la oficina que te den el permiso de entregar rutas o de vender.', textAlign: TextAlign.center),
              TextButton(onPressed: app.salir, child: const Text('Cambiar de usuario')),
            ]),
          ),
        ),
      );
    }
    final i = _i.clamp(0, pantallas.length - 1);
    return Scaffold(
      body: pantallas[i].$1,
      bottomNavigationBar: NavigationBar(
        selectedIndex: i,
        onDestinationSelected: (v) => setState(() => _i = v),
        destinations: [for (final p in pantallas) p.$2],
      ),
    );
  }
}
