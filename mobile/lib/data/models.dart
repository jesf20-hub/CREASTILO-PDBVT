/// Lo que el celular guarda del servidor (GET /movil/arranque) y lo que hace sin señal.
library;

double numero(dynamic v) {
  if (v == null) return 0;
  if (v is num) return v.toDouble();
  return double.tryParse(v.toString()) ?? 0;
}

String dinero(num v) => '\$${v.toStringAsFixed(2)}';

/// Cantidad sin ceros de más: 2 → "2", 1.25 → "1.25", 0.333 → "0.333".
String cantidad(num v) {
  final s = v.toStringAsFixed(3);
  return s.contains('.') ? s.replaceFirst(RegExp(r'\.?0+$'), '') : s;
}

class Producto {
  final int id;
  final String codigo;
  final String? codigoBarras;
  final String nombre;
  final double precio;
  final double ivaTasa;
  final bool ventaPorPeso;
  final String? unidad;

  Producto({required this.id, required this.codigo, this.codigoBarras, required this.nombre, required this.precio,
      this.ivaTasa = 0, this.ventaPorPeso = false, this.unidad});

  factory Producto.fromJson(Map<String, dynamic> j) => Producto(
        id: j['id'] as int,
        codigo: (j['codigoInterno'] ?? '').toString(),
        codigoBarras: j['codigoBarras']?.toString(),
        nombre: (j['descripcionCorta'] ?? '').toString(),
        precio: numero(j['precioMenudeo']),
        ivaTasa: numero(j['iva']),
        ventaPorPeso: j['ventaPorPeso'] == true,
        unidad: j['unidad']?.toString(),
      );

  bool coincide(String q) {
    final t = q.trim().toLowerCase();
    if (t.isEmpty) return true;
    return nombre.toLowerCase().contains(t) || codigo.toLowerCase() == t || codigoBarras == q.trim();
  }
}

class Cliente {
  final int id;
  final String nombre;
  final String? direccion;
  final String? telefono;
  final List<int> dias;

  Cliente({required this.id, required this.nombre, this.direccion, this.telefono, this.dias = const []});

  factory Cliente.fromJson(Map<String, dynamic> j) {
    final comercial = (j['nombreComercial'] ?? '').toString().trim();
    final dir = [j['direccion'], j['colonia']].where((x) => x != null && x.toString().trim().isNotEmpty).join(', ');
    return Cliente(
      id: j['id'] as int,
      nombre: comercial.isNotEmpty ? comercial : (j['razonSocial'] ?? 'Cliente ${j['id']}').toString(),
      direccion: dir.isEmpty ? null : dir,
      telefono: j['contactoTelefono']?.toString(),
      dias: ((j['dias'] as List?) ?? const []).map((d) => (d as num).toInt()).toList(),
    );
  }
}

class Motivo {
  final int id;
  final String tipo;
  final String descripcion;
  Motivo(this.id, this.tipo, this.descripcion);
  factory Motivo.fromJson(Map<String, dynamic> j) => Motivo(j['id'] as int, j['tipo'].toString(), j['descripcion'].toString());
}

class LineaPedido {
  final int pedidoDetalleId;
  final int productoId;
  final String nombre;
  final double precio;
  /// Lo que va en la camioneta para este cliente (lo máximo que se puede entregar).
  final double enCamioneta;
  LineaPedido({required this.pedidoDetalleId, required this.productoId, required this.nombre, required this.precio, required this.enCamioneta});

  factory LineaPedido.fromJson(Map<String, dynamic> j) => LineaPedido(
        pedidoDetalleId: j['id'] as int,
        productoId: j['productoId'] as int,
        nombre: ((j['producto'] as Map?)?['descripcionCorta'] ?? 'Producto ${j['productoId']}').toString(),
        precio: numero(j['precioUnitario']),
        enCamioneta: numero(j['cantidadEnTransito']),
      );
}

class Parada {
  final int id;
  final int secuencia;
  /// PENDIENTE, ENTREGADO, ENTREGADO_PARCIAL o NO_ENTREGADO según el servidor.
  final String estatus;
  final Cliente cliente;
  final String pedidoFolio;
  final double ivaPedido;
  final List<LineaPedido> lineas;

  Parada({required this.id, required this.secuencia, required this.estatus, required this.cliente, required this.pedidoFolio,
      required this.ivaPedido, required this.lineas});

  factory Parada.fromJson(Map<String, dynamic> j) {
    final pedido = (j['pedido'] as Map?)?.cast<String, dynamic>() ?? const {};
    final subtotal = numero(pedido['subtotal']);
    return Parada(
      id: j['id'] as int,
      secuencia: (j['secuencia'] as num?)?.toInt() ?? 0,
      estatus: (j['estatus'] ?? 'PENDIENTE').toString(),
      cliente: Cliente.fromJson((j['cliente'] as Map).cast<String, dynamic>()),
      pedidoFolio: (pedido['folio'] ?? '').toString(),
      ivaPedido: subtotal > 0 ? numero(pedido['iva']) / subtotal : 0,
      lineas: ((pedido['detalles'] as List?) ?? const [])
          .map((d) => LineaPedido.fromJson((d as Map).cast<String, dynamic>()))
          .where((l) => l.enCamioneta > 0)
          .toList(),
    );
  }

  bool get pendiente => estatus == 'PENDIENTE';

  /// Importe de lo entregado (con IVA del pedido).
  double importe(Map<int, double> entregado) {
    var s = 0.0;
    for (final l in lineas) {
      s += (entregado[l.pedidoDetalleId] ?? l.enCamioneta) * l.precio;
    }
    return double.parse((s * (1 + ivaPedido)).toStringAsFixed(2));
  }
}

class Ruta {
  final int id;
  final String folio;
  final String nombre;
  final String estatus;
  final List<Parada> paradas;
  Ruta({required this.id, required this.folio, required this.nombre, required this.estatus, required this.paradas});

  factory Ruta.fromJson(Map<String, dynamic> j) => Ruta(
        id: j['id'] as int,
        folio: j['folio'].toString(),
        nombre: (j['nombre'] ?? j['folio']).toString(),
        estatus: j['estatus'].toString(),
        paradas: ((j['paradas'] as List?) ?? const []).map((p) => Parada.fromJson((p as Map).cast<String, dynamic>())).toList()
          ..sort((a, b) => a.secuencia.compareTo(b.secuencia)),
      );
}

/// Lo que se descargó al iniciar el día.
class Arranque {
  final DateTime generado;
  final String dia;
  final String nombreUsuario;
  final bool chofer;
  final bool vendedor;
  final bool visitas;
  final List<Producto> productos;
  final List<Motivo> motivos;
  final List<Ruta> rutas;
  final List<Cliente> clientes;
  /// Ids de los clientes que tocan hoy (agenda del vendedor).
  final List<int> agendaHoy;
  final bool carteraAsignada;

  Arranque({required this.generado, required this.dia, required this.nombreUsuario, required this.chofer, required this.vendedor,
      required this.visitas, required this.productos, required this.motivos, required this.rutas, required this.clientes,
      required this.agendaHoy, required this.carteraAsignada});

  factory Arranque.fromJson(Map<String, dynamic> j) {
    final roles = (j['roles'] as Map?)?.cast<String, dynamic>() ?? const {};
    final u = (j['usuario'] as Map?)?.cast<String, dynamic>() ?? const {};
    final agenda = (j['agenda'] as Map?)?.cast<String, dynamic>();
    List<T> lista<T>(String k, T Function(Map<String, dynamic>) f) =>
        ((j[k] as List?) ?? const []).map((x) => f((x as Map).cast<String, dynamic>())).toList();
    return Arranque(
      generado: DateTime.tryParse(j['generado']?.toString() ?? '') ?? DateTime.now(),
      dia: (j['dia'] ?? '').toString(),
      nombreUsuario: [u['nombre'], u['apellidos']].where((x) => x != null).join(' '),
      chofer: roles['chofer'] == true,
      vendedor: roles['vendedor'] == true,
      visitas: roles['visitas'] == true,
      productos: lista('productos', Producto.fromJson),
      motivos: lista('motivos', Motivo.fromJson),
      rutas: lista('rutas', Ruta.fromJson),
      clientes: lista('clientes', Cliente.fromJson),
      agendaHoy: ((agenda?['clientes'] as List?) ?? const []).map((c) => (c as Map)['id'] as int).toList(),
      carteraAsignada: j['carteraAsignada'] == true,
    );
  }

  Producto? producto(int id) {
    for (final p in productos) {
      if (p.id == id) return p;
    }
    return null;
  }

  List<Motivo> motivosDe(String tipo) => motivos.where((m) => m.tipo == tipo).toList();
}

enum EstadoOperacion { pendiente, aplicada, rechazada }

/// Algo que se hizo en el teléfono y hay que mandar al servidor.
class Operacion {
  final String uuid;
  final String tipo; // PEDIDO, ENTREGA, NO_ENTREGA, VISITA
  final DateTime fecha;
  final Map<String, dynamic> datos;
  /// Para mostrar en la lista: "Entrega a Abarrotes Lupita".
  final String descripcion;
  EstadoOperacion estado;
  String? mensaje;
  String? folio;
  int intentos;

  Operacion({required this.uuid, required this.tipo, required this.fecha, required this.datos, required this.descripcion,
      this.estado = EstadoOperacion.pendiente, this.mensaje, this.folio, this.intentos = 0});

  Map<String, dynamic> aEnvio() => {'uuid': uuid, 'tipo': tipo, 'fecha': fecha.toUtc().toIso8601String(), 'datos': datos};

  Map<String, dynamic> toJson() => {
        'uuid': uuid, 'tipo': tipo, 'fecha': fecha.toIso8601String(), 'datos': datos, 'descripcion': descripcion,
        'estado': estado.name, 'mensaje': mensaje, 'folio': folio, 'intentos': intentos,
      };

  factory Operacion.fromJson(Map<String, dynamic> j) => Operacion(
        uuid: j['uuid'] as String,
        tipo: j['tipo'] as String,
        fecha: DateTime.parse(j['fecha'] as String),
        datos: (j['datos'] as Map).cast<String, dynamic>(),
        descripcion: (j['descripcion'] ?? j['tipo']).toString(),
        estado: EstadoOperacion.values.byName((j['estado'] ?? 'pendiente') as String),
        mensaje: j['mensaje'] as String?,
        folio: j['folio'] as String?,
        intentos: (j['intentos'] as num?)?.toInt() ?? 0,
      );

  /// La parada que toca esta operación (entrega o no entrega), para marcarla sin esperar al servidor.
  int? get paradaId => (tipo == 'ENTREGA' || tipo == 'NO_ENTREGA') ? (datos['paradaId'] as num?)?.toInt() : null;
  int? get clienteId => (datos['clienteId'] as num?)?.toInt();
}
