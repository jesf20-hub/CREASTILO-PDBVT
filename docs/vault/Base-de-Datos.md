# Base de Datos

Ver también: [[Index]] · [[Arquitectura]] · [[Modulos]]

`backend/prisma/schema.prisma` — **84 modelos**. PostgreSQL 18 en desarrollo local, 16-alpine en Docker/CI (ver [[../../CONTEXTO.md|CONTEXTO.md]] sección 1 sobre esta discrepancia de versión).

## Diagrama ER — núcleo transaccional

Las 84 tablas completas no caben en un diagrama legible; este cubre el núcleo que casi todo módulo toca: catálogo, inventario, ventas y CxC.

```mermaid
erDiagram
    Producto ||--o{ Inventario : "tiene existencia en"
    Producto ||--o{ VentaDetalle : "se vende en"
    Producto }o--|| Categoria : "pertenece a"
    Producto }o--|| Marca : "es de"
    Almacen ||--o{ Inventario : "guarda"
    Inventario ||--o{ MovimientoInventario : "registra"

    Cliente ||--o{ Venta : "realiza"
    Venta ||--o{ VentaDetalle : "contiene"
    Venta ||--o{ VentaPago : "se paga con"
    Venta ||--o| CfdiComplemento : "puede timbrarse"
    Venta ||--o| CuentaCobrar : "genera (si es crédito)"
    CuentaCobrar ||--o{ CuentaCobrarAbono : "se abona con"

    Proveedor ||--o{ OrdenCompra : "recibe"
    OrdenCompra ||--o{ OrdenCompraDetalle : "contiene"
    OrdenCompra ||--o{ RecepcionCompra : "se recibe en"
    Proveedor ||--o{ FacturaProveedor : "factura"
    FacturaProveedor ||--o| CuentaPagar : "genera"

    Usuario }o--o{ Rol : "tiene (vía UsuariosRoles)"
    Rol }o--o{ Permiso : "otorga (vía RolesPermisos)"
    Sucursal ||--o{ Almacen : "opera"
    Sucursal ||--o{ Venta : "registra"
```

## Familias de modelos (agrupación funcional)

| Familia | Modelos representativos | Módulo relacionado |
|---|---|---|
| Catálogo | `Producto`, `Categoria`, `Marca`, `UnidadMedida`, `ProductoLote` | `products` |
| Inventario | `Inventario`, `MovimientoInventario`, `Almacen` | `inventory`, `warehouses` |
| Ventas | `Venta`, `VentaDetalle`, `VentaPago`, `Pedido`, `Remision`, `HoldVenta` | `sales`, `pedidos` |
| Cartera | `CuentaCobrar`, `CuentaCobrarAbono`, `CuentaPagar`, `CuentaPagarPago` | `accounts-receivable`, `accounts-payable` |
| Compras | `SolicitudCompra`, `OrdenCompra`, `RecepcionCompra`, `FacturaProveedor` | `purchases` |
| CFDI | `CfdiCatalogo`, `CfdiComplemento`, `CfdiConfiguracion` | `cfdi` |
| Contabilidad | `CuentaContable`, `Poliza`, `MovimientoPoliza`, `CentroCosto`, `SaldoCuenta` | `contable` |
| Carta Porte | `CartaPorte`, `CartaPorteUbicacion`, `CartaPorteMercancia`, `CartaPorteVehiculo` | `carta-porte` |
| CRM | `Oportunidad`, `Actividad`, `Recordatorio` | `crm` |
| Seguridad | `Usuario`, `Rol`, `Permiso`, `RolesPermisos`, `UsuariosRoles`, `RefreshToken`, `AccesoLog` | `auth`, `users`, `roles` |
| Multi-tenant | `Tenant`, `TenantSucursal` | `tenant` — ver nota de madurez en [[Modulos]] |

## Comandos útiles

```bash
cd backend
npx prisma generate              # regenerar cliente tras cambios de schema
npx prisma db push --force-reset # recrear schema completo (dev)
npx prisma db seed                # usuarios/roles/permisos/catálogos
npx ts-node prisma/seed-data.ts    # productos/clientes/proveedores de ejemplo
npx prisma studio                  # explorador visual de datos (útil sin MCP de Postgres)
```

> Si activaste el MCP de Postgres (ver [[../../MCP_SETUP.md|MCP_SETUP.md]]), puedes pedirme consultas directas en vez de abrir Prisma Studio o escribir SQL a mano.
