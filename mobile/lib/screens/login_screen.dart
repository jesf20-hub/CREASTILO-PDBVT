import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../api/api_client.dart';
import '../state/app_state.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _form = GlobalKey<FormState>();
  final _servidor = TextEditingController();
  final _usuario = TextEditingController();
  final _contrasena = TextEditingController();
  bool _enviando = false;
  bool _ver = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final app = context.read<AppState>();
    app.store.leer('servidor').then((s) => _servidor.text = s ?? '');
    app.store.leer('usuario').then((u) => _usuario.text = u ?? '');
  }

  Future<void> _entrar() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _enviando = true;
      _error = null;
    });
    try {
      await context.read<AppState>().entrar(_servidor.text, _usuario.text, _contrasena.text);
    } on ApiError catch (e) {
      setState(() => _error = e.status == 401 ? 'Usuario o contraseña incorrectos' : e.mensaje);
    } finally {
      if (mounted) setState(() => _enviando = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final aviso = context.watch<AppState>().aviso;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Form(
                key: _form,
                child: AutofillGroup(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Icon(Icons.local_shipping_outlined, size: 56, color: Theme.of(context).colorScheme.primary),
                      const SizedBox(height: 8),
                      Text('ERP Abarrotes', textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineSmall),
                      const Text('Chofer y vendedor', textAlign: TextAlign.center),
                      const SizedBox(height: 24),
                      if (aviso != null) ...[
                        Text(aviso, style: TextStyle(color: Theme.of(context).colorScheme.error)),
                        const SizedBox(height: 12),
                      ],
                      TextFormField(
                        controller: _servidor,
                        keyboardType: TextInputType.url,
                        decoration: const InputDecoration(labelText: 'Servidor', hintText: '192.168.1.10:3100', helperText: 'El que te dio la oficina', border: OutlineInputBorder()),
                        validator: (v) => (v ?? '').trim().isEmpty ? 'Escribe el servidor' : null,
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        controller: _usuario,
                        autofillHints: const [AutofillHints.username],
                        decoration: const InputDecoration(labelText: 'Usuario', border: OutlineInputBorder()),
                        validator: (v) => (v ?? '').trim().isEmpty ? 'Escribe tu usuario' : null,
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        controller: _contrasena,
                        obscureText: !_ver,
                        autofillHints: const [AutofillHints.password],
                        onFieldSubmitted: (_) => _entrar(),
                        decoration: InputDecoration(
                          labelText: 'Contraseña',
                          border: const OutlineInputBorder(),
                          suffixIcon: IconButton(
                            tooltip: _ver ? 'Ocultar contraseña' : 'Ver contraseña',
                            icon: Icon(_ver ? Icons.visibility_off : Icons.visibility),
                            onPressed: () => setState(() => _ver = !_ver),
                          ),
                        ),
                        validator: (v) => (v ?? '').isEmpty ? 'Escribe tu contraseña' : null,
                      ),
                      if (_error != null) ...[
                        const SizedBox(height: 12),
                        Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
                      ],
                      const SizedBox(height: 20),
                      FilledButton(
                        onPressed: _enviando ? null : _entrar,
                        child: Padding(padding: const EdgeInsets.all(12), child: Text(_enviando ? 'Entrando…' : 'Entrar')),
                      ),
                      const SizedBox(height: 12),
                      const Text('Para entrar se necesita señal. Después puedes trabajar sin ella: lo que hagas se manda solo cuando vuelva.',
                          textAlign: TextAlign.center, style: TextStyle(fontSize: 12)),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
