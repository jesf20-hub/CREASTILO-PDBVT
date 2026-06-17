# FASE 1 - ARQUITECTURA DEL SISTEMA ERP
## Comercializadora de Abarrotes - México

---

## 1. VISIÓN GENERAL DE ARQUITECTURA

### 1.1 Diagrama de Arquitectura (C4 - Nivel 1)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                            CLIENTES (Frontend)                              │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐  │
│  │ Web App  │  │   POS    │  │   Móvil  │  │  API     │  │  Escáner     │  │
│  │ (React)  │  │ (React)  │  │ (Flutter)│  │  Docs    │  │  Código     │  │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘  │  Barras      │  │
│       │             │             │             │         └──────────────┘  │
└───────┼─────────────┼─────────────┼─────────────┼──────────────────────────┘
        │             │             │             │
        ▼             ▼             ▼             ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                         API GATEWAY / LOAD BALANCER                         │
│                        (Nginx / Traefik)                                    │
└─────────────────────────────────┬───────────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                        BACKEND (API REST)                                   │
│  ┌──────────────────────────────────────────────────────────────────────┐   │
│  │                    ASP.NET Core 8 / Node.js (NestJS)                 │   │
│  │  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌──────────────┐  │   │
│  │  │Auth     │ │Products │ │Inventory│ │Sales    │ │Purchases     │  │   │
│  │  │Module   │ │Module   │ │Module   │ │Module   │ │Module        │  │   │
│  │  └─────────┘ └─────────┘ └─────────┘ └─────────┘ └──────────────┘  │   │
│  │  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌──────────────┐  │   │
│  │  │Clients  │ │Accounts │ │Accounts │ │Reports  │ │Audit         │  │   │
│  │  │Module   │ │Receivable│ │Payable  │ │Module   │ │Module        │  │   │
│  │  └─────────┘ └─────────┘ └─────────┘ └─────────┘ └──────────────┘  │   │
│  └──────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────┬───────────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                      CAPA DE SERVICIOS                                      │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌────────────────┐  │
│  │ Cache (Redis)│  │ Bus(rabbitMQ)│  │  Search (ES) │  │  File Storage  │  │
│  └──────────────┘  └──────────────┘  └──────────────┘  └────────────────┘  │
└─────────────────────────────────┬───────────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                         BASE DE DATOS                                       │
│  ┌───────────────────┐  ┌───────────────────┐  ┌────────────────────────┐  │
│  │ PostgreSQL (Principal) │  │  SQLite (POS Offline)│  │  MongoDB (Auditoría) │  │
│  └───────────────────┘  └───────────────────┘  └────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 1.2 Stack Tecnológico Propuesto

| Capa | Tecnología | Justificación |
|------|-----------|--------------|
| **Frontend Web** | React 18 + TypeScript + Vite | Rendimiento, escalabilidad, ecosistema maduro |
| **UI Framework** | Ant Design / Material UI | Componentes listos para ERP, tablas, formularios |
| **POS (Punto Venta)** | React + Zustand (estado local) | Respuesta rápida, offline-first |
| **Backend** | Node.js + NestJS + TypeScript | Modular, decorators, similar a Angular |
| **API** | REST + GraphQL (reportes) | REST para CRUD, GraphQL para dashboards |
| **Base de Datos** | PostgreSQL 16 | Relacional, transaccional, JSONB |
| **Cache** | Redis 7 | Sesiones, caché de productos, colas |
| **Bus** | RabbitMQ | Eventos asíncronos, integraciones |
| **Search** | Elasticsearch (opcional) | Búsqueda avanzada de productos |
| **File Storage** | MinIO / S3 | Imágenes de productos, CFDI |
| **Autenticación** | JWT + OAuth2 | Stateless, seguro |
| **Documentación** | Swagger / OpenAPI | Documentación automática de API |
| **Contenedores** | Docker + Docker Compose | Desarrollo y producción estandarizados |
| **CI/CD** | GitHub Actions | Automatización de pruebas y despliegue |

### 1.3 Principios Arquitectónicos

1. **Domain-Driven Design (DDD)** - Cada módulo es un dominio independiente
2. **Clean Architecture** - Separación en capas: Presentation → Application → Domain → Infrastructure
3. **CQRS** - Separación de comandos (escritura) y consultas (lectura)
4. **Event Sourcing** - Para auditoría y trazabilidad
5. **SOLID** - Principios de diseño orientado a objetos
6. **Offline-First** - POS debe funcionar sin conexión
7. **API-First** - Todo se expone mediante APIs

---

## 2. ESTRUCTURA DE MÓDULOS

### 2.1 Mapa de Módulos y Dependencias

```
┌─────────────────────────────────────────────────────────────────────┐
│                          ERP ABARROTERO                            │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐          │
│  │   SEGURIDAD  │───▶│  AUDITORÍA   │◀───│   REPORTES   │          │
│  └──────┬───────┘    └──────────────┘    └──────────────┘          │
│         │                                                          │
│         ▼                                                          │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐          │
│  │  PRODUCTOS   │───▶│ INVENTARIOS  │◀───│   LOTES      │          │
│  └──────┬───────┘    └──────┬───────┘    └──────┬───────┘          │
│         │                   │                    │                  │
│         ▼                   ▼                    ▼                  │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐          │
│  │   COMPRAS    │───▶│  ALMACENES   │◀───│   TRASPASOS  │          │
│  └──────┬───────┘    └──────┬───────┘    └──────────────┘          │
│         │                   │                                       │
│         ▼                   ▼                                       │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐          │
│  │   VENTAS     │───▶│   CLIENTES   │    │  CUENTAS     │          │
│  │   (POS)      │    └──────┬───────┘    │   POR        │          │
│  └──────────────┘           │            │   COBRAR     │          │
│                             │            └──────────────┘          │
│                             ▼                                       │
│                    ┌──────────────────┐    ┌──────────────┐          │
│                    │  CUENTAS POR     │    │   PROVEEDORES│          │
│                    │  PAGAR           │    └──────────────┘          │
│                    └──────────────────┘                              │
└─────────────────────────────────────────────────────────────────────┘
```

### 2.2 Definición de Módulos

#### MÓDULO: SEGURIDAD (Auth)
- Registro y autenticación de usuarios
- Roles y permisos granulares
- Recuperación de contraseña
- Sesiones JWT
- Bloqueo por intentos fallidos
- Doble factor (opcional)

#### MÓDULO: PRODUCTOS
- Catálogo maestro de productos
- Categorización jerárquica
- Múltiples precios y proveedores
- Imágenes y códigos de barras
- Importación/exportación masiva

#### MÓDULO: INVENTARIOS
- Control de existencias por almacén
- Movimientos (entrada, salida, ajuste, merma, devolución)
- FIFO/LIFO para costeo
- Stock mínimo, máximo, punto de reorden
- Congelamiento de inventario para conteo cíclico

#### MÓDULO: LOTES Y CADUCIDADES
- Trazabilidad por lote
- Alertas de caducidad
- PEPS (FIFO) automático
- Cuarentena de lotes

#### MÓDULO: ALMACENES
- Múltiples sucursales/almacenes
- Traspasos entre almacenes
- Jerarquía de almacenes
- Responsable por almacén

#### MÓDULO: COMPRAS
- Solicitud de compra con flujo de aprobación
- Órdenes de compra
- Recepción contra orden
- Facturación de proveedores
- Costeo (último costo, costo promedio)

#### MÓDULO: VENTAS (POS)
- Punto de venta rápido
- Escaneo de código de barras
- Venta de contado y crédito
- Múltiples métodos de pago
- Descuentos y promociones
- Cancelación de venta

#### MÓDULO: CLIENTES
- Registro con RFC y datos fiscales
- Límite y días de crédito
- Historial de compras
- Contactos múltiples

#### MÓDULO: CUENTAS POR COBRAR
- Facturas de venta a crédito
- Abonos y pagos parciales
- Antigüedad de saldos
- Estados de cuenta
- Cobranza (llamadas, recordatorios)

#### MÓDULO: CUENTAS POR PAGAR
- Facturas de proveedor
- Programación de pagos
- Descuentos por pronto pago
- Antigüedad de cuentas

#### MÓDULO: PROVEEDORES
- Registro con RFC
- Múltiples contactos
- Historial de compras
- Evaluación de proveedores

#### MÓDULO: REPORTES
- Reportes predefinidos (inventarios, ventas, compras, cobranza)
- Exportación a Excel, PDF, CSV
- Programación de reportes

#### MÓDULO: DASHBOARD
- KPIs en tiempo real
- Gráficos interactivos
- Ventas del día/semana/mes
- Alertas visuales

#### MÓDULO: AUDITORÍA
- Log inmutable de todas las operaciones
- Who, What, When, Where, Why
- Reconstrucción de estado histórico

---

## 3. CASOS DE USO PRINCIPALES

### 3.1 Diagrama de Casos de Uso (Nivel Alto)

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         SISTEMA ERP ABARROTERO                          │
│                                                                         │
│  ┌───────────────┐                                                     │
│  │  Administrador ├──[Gestionar Usuarios]──[Configurar Sistema]        │
│  └───────┬───────┘  [Ver Auditoría]──────[Gestionar Roles]            │
│          │                                                              │
│  ┌───────┴───────┐                                                     │
│  │   Gerente     ├──[Ver Dashboard]─────[Autorizar Traspasos]          │
│  └───────┬───────┘  [Ver Reportes]─────[Aprobar Compras]              │
│          │                                                              │
│  ┌───────┴───────┐                                                     │
│  │   Compras     ├──[Crear OC]─────────[Recibir Mercancía]             │
│  └───────┬───────┘  [Registrar Proveedor]──[Solicitar Compra]         │
│          │                                                              │
│  ┌───────┴───────┐                                                     │
│  │   Ventas      ├──[Realizar Venta POS]──[Crear Cliente]              │
│  └───────┬───────┘  [Cotizar]───────────[Devolución]                  │
│          │                                                              │
│  ┌───────┴───────┐                                                     │
│  │   Almacén     ├──[Ajustar Inventario]──[Traspasar]                  │
│  └───────┬───────┘  [Registrar Merma]───[Conteo Cíclico]             │
│          │                                                              │
│  ┌───────┴───────┐                                                     │
│  │   Contabilidad├──[Conciliar Pagos]──[Generar Pólizas]              │
│  └───────┬───────┘                                                     │
│          │                                                              │
│  ┌───────┴───────┐                                                     │
│  │   Cajero      ├──[Cobrar Venta]────[Consultar Precio]              │
│  └───────────────┘  [Abrar Caja]──────[Cerrar Caja]                  │
└─────────────────────────────────────────────────────────────────────────┘
```

### 3.2 Casos de Uso Detallados

#### UC-01: Registrar Producto
| Campo | Descripción |
|-------|-------------|
| **Actor** | Compras, Administrador |
| **Precondición** | Usuario autenticado con permiso `products.create` |
| **Flujo** | 1. Usuario accede a Catálogo → Productos → Nuevo<br>2. Captura código, nombre, categoría, precios<br>3. Asigna proveedor principal<br>4. Guarda → Sistema valida duplicados<br>5. Producto creado con estatus "Activo" |
| **Postcondición** | Producto disponible en catálogo e inventarios |

#### UC-02: Realizar Venta POS
| Campo | Descripción |
|-------|-------------|
| **Actor** | Cajero, Ventas |
| **Precondición** | Caja abierta, usuario con permiso `sales.create` |
| **Flujo** | 1. Usuario selecciona "Nueva Venta"<br>2. Escanea código de barras o busca producto<br>3. Sistema muestra precio según tipo de cliente<br>4. Agrega productos al carrito<br>5. Selecciona método de pago (efectivo/tarjeta/transferencia/mixto)<br>6. Si es crédito, verifica límite del cliente<br>7. Procesa pago<br>8. Sistema descarga inventario (FIFO)<br>9. Genera ticket/recibo |
| **Postcondición** | Inventario actualizado, movimiento registrado, cuenta por cobrar si aplica |

#### UC-03: Traspaso entre Almacenes
| Campo | Descripción |
|-------|-------------|
| **Actor** | Almacén, Gerente (autoriza) |
| **Precondición** | Existencias suficientes en origen |
| **Flujo** | 1. Usuario crea solicitud de traspaso<br>2. Selecciona almacén origen y destino<br>3. Agrega productos y cantidades<br>4. Envía a autorización<br>5. Gerente aprueba/rechaza<br>6. Si aprueba, sistema descarga de origen y carga en destino |
| **Postcondición** | Existencias ajustadas en ambos almacenes |

#### UC-04: Recepción de Compra
| Campo | Descripción |
|-------|-------------|
| **Actor** | Compras, Almacén |
| **Precondición** | OC emitida y confirmada |
| **Flujo** | 1. Usuario selecciona OC pendiente de recepción<br>2. Captura cantidades recibidas (parcial/total)<br>3. Registra factura de proveedor<br>4. Sistema actualiza inventario y costos<br>5. Genera movimiento de entrada |
| **Postcondición** | Inventario incrementado, cuenta por pagar creada |

#### UC-05: Cobro a Cliente
| Actor | Cuentas por Cobrar |
|-------|-------------------|
| **Precondición** | Cliente con saldo pendiente |
| **Flujo** | 1. Usuario busca cliente<br>2. Sistema muestra saldo y facturas pendientes<br>3. Usuario selecciona factura(s) a pagar<br>4. Capta monto y método de pago<br>5. Sistema aplica abono<br>6. Si saldo = 0, cierra factura |
| **Postcondición** | Saldo actualizado, movimiento registrado |

---

## 4. MODELO DE DATOS - DISEÑO ENTIDAD-RELACIÓN

### 4.1 Diagrama Entidad-Relación (Texto)

```
┌─────────────────┐     ┌─────────────────────┐     ┌───────────────────┐
│    usuarios     │     │    roles            │     │   permisos        │
├─────────────────┤     ├─────────────────────┤     ├───────────────────┤
│ id (PK)         │────▶│ id (PK)             │     │ id (PK)           │
│ username         │     │ nombre              │◀────│ nombre            │
│ email            │     │ descripcion         │     │ descripcion       │
│ password_hash    │     │ estatus             │     │ recurso           │
│ nombre           │     └─────────────────────┘     │ accion            │
│ apellidos        │                                   └───────────────────┘
│ telefono         │
│ activo           │     ┌─────────────────────┐
│ ultimo_acceso    │     │  roles_permisos     │
└─────────────────┘     ├─────────────────────┤
        │               │ rol_id (FK)          │
        │               │ permiso_id (FK)      │
        │               └─────────────────────┘
        │
        ▼
┌─────────────────┐     ┌─────────────────────┐     ┌───────────────────┐
│ usuarios_roles  │     │  almacenes          │     │  categorias       │
├─────────────────┤     ├─────────────────────┤     ├───────────────────┤
│ usuario_id (FK) │     │ id (PK)             │     │ id (PK)           │
│ rol_id (FK)     │     │ codigo              │     │ nombre             │
└─────────────────┘     │ nombre              │     │ descripcion        │
                        │ direccion           │     │ categoria_padre_id│
                        │ telefono            │     │ estatus            │
┌─────────────────┐     │ responsable_id (FK) │     └───────────────────┘
│ proveedores     │     │ activo              │
├─────────────────┤     └─────────────────────┘
│ id (PK)         │                                 ┌───────────────────┐
│ codigo           │                                 │  unidades_medida  │
│ rfc              │     ┌─────────────────────┐     ├───────────────────┤
│ razon_social     │     │  productos          │     │ id (PK)           │
│ nombre_comercial │◀───▶├─────────────────────┤     │ codigo             │
│ contacto_nombre  │     │ id (PK)             │     │ nombre             │
│ contacto_email   │     │ codigo_interno      │     │ abreviacion        │
│ contacto_tel     │     │ codigo_barras       │     └───────────────────┘
│ direccion        │     │ descripcion_corta   │
│ ciudad           │     │ descripcion_larga   │            │
│ estado           │     │ marca               │            │
│ cp               │     │ categoria_id (FK)   │────────────┘
│ dias_credito     │     │ unidad_medida_id(FK)│
│ limite_credito   │     │ iva                │     ┌───────────────────┐
│ saldo_actual     │     │ precio_compra       │     │ producto_lotes    │
│ estatus          │     │ precio_menudeo      │├───▶├───────────────────┤
└─────────────────┘     │ precio_mayoreo      │     │ id (PK)           │
                        │ precio_distribuidor │     │ producto_id (FK)  │
┌─────────────────┐     │ margen_utilidad     │     │ lote_numero       │
│ prod_proveedores│     │ imagen_url          │     │ proveedor_id (FK) │
├─────────────────┤     │ estatus             │     │ fecha_ingreso     │
│ producto_id(FK) │     │ created_at          │     │ fecha_caducidad   │
│ proveedor_id(FK)│     │ updated_at          │     │ cantidad_inicial  │
│ es_principal(B) │     └─────────────────────┘     │ cantidad_actual   │
│ ultimo_costo    │                                  │ costo_unitario    │
└─────────────────┘                                  │ estatus           │
                                                     └───────────────────┘
┌─────────────────┐     ┌─────────────────────┐              │
│ clientes        │     │  inventario          │              │
├─────────────────┤     ├─────────────────────┤              │
│ id (PK)         │     │ id (PK)             │              │
│ codigo           │     │ producto_id (FK)    │              │
│ rfc              │     │ almacen_id (FK)     │◀─────────────┘
│ razon_social     │     │ lote_id (FK)        │
│ nombre_comercial │     │ existencia_actual   │     ┌───────────────────┐
│ contacto_nombre  │     │ existencia_comprom  │     │ movimientos_inv   │
│ contacto_email   │     │ existencia_minima   │├───▶├───────────────────┤
│ contacto_tel     │     │ existencia_maxima   │     │ id (PK)           │
│ direccion        │     │ punto_reorden       │     │ producto_id (FK)  │
│ ciudad           │     │ ultimo_costo        │     │ almacen_id (FK)   │
│ estado           │     │ costo_promedio      │     │ lote_id (FK)      │
│ cp               │     │ created_at          │     │ tipo_movimiento   │
│ dias_credito     │     │ updated_at          │     │ (#entrada, salida, │
│ limite_credito   │     └─────────────────────┘     │  ajuste+, ajuste-, │
│ saldo_actual     │                                   │  merma, devolucion)│
│ estatus          │                                   │ referencia_tipo   │
│ created_at       │                                   │ referencia_id     │
└─────────────────┘                                   │ cantidad           │
                                                      │ costo_unitario     │
                                                      │ costo_total        │
                                                      │ usuario_id (FK)    │
                                                      │ fecha_movimiento   │
                                                      │ observaciones      │
                                                      │ created_at         │
                                                      └────────────────────┘
```

### 4.2 Diccionario de Tablas (45+ tablas principales)

A continuación el detalle de tablas con tipos, restricciones e índices.

---

## 5. DISEÑO DE BASE DE DATOS - SQL COMPLETO

Generaré el script SQL completo para PostgreSQL 16 con todas las tablas, relaciones, índices, restricciones, funciones y procedimientos almacenados.

¿**AUTORIZAS** continuar con la generación del script SQL completo (500+ líneas) para la base de datos del ERP?

Una vez aprobado, continuaré con:
- Script SQL completo
- Diagrama de navegación del frontend
- Plan de implementación detallado
