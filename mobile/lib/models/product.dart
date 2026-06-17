class Product {
  final int id;
  final String codigoInterno;
  final String? codigoBarras;
  final String descripcionCorta;
  final double precioMenudeo;
  final double precioMayoreo;
  final int categoriaId;
  final String? imagenUrl;
  final double existenciaActual;
  final String estatus;

  Product({
    required this.id,
    required this.codigoInterno,
    this.codigoBarras,
    required this.descripcionCorta,
    required this.precioMenudeo,
    this.precioMayoreo = 0,
    this.categoriaId = 0,
    this.imagenUrl,
    this.existenciaActual = 0,
    this.estatus = 'ACTIVO',
  });

  factory Product.fromJson(Map<String, dynamic> json) {
    return Product(
      id: json['id'] ?? 0,
      codigoInterno: json['codigoInterno'] ?? '',
      codigoBarras: json['codigoBarras'],
      descripcionCorta: json['descripcionCorta'] ?? '',
      precioMenudeo: (json['precioMenudeo'] ?? 0).toDouble(),
      precioMayoreo: (json['precioMayoreo'] ?? 0).toDouble(),
      categoriaId: json['categoriaId'] ?? 0,
      imagenUrl: json['imagenUrl'],
      existenciaActual: json['existenciaActual']?.toDouble() ?? 0,
      estatus: json['estatus'] ?? 'ACTIVO',
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id, 'codigoInterno': codigoInterno, 'codigoBarras': codigoBarras,
    'descripcionCorta': descripcionCorta, 'precioMenudeo': precioMenudeo,
    'precioMayoreo': precioMayoreo,
  };
}
