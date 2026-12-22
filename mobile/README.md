# ERP Abarrotes — app del celular

App de Flutter para el **chofer** (entregar la ruta) y el **vendedor** (pedidos y visitas).
Trabaja sin señal: todo se guarda en el teléfono y se manda solo cuando hay conexión.
Decisión: `docs/vault/Decisiones/ADR-014-fase-4-avanzado.md`.

## Qué hace

- **Chofer** (permiso `rutas.deliver`): ve sus rutas cargadas, entrega cada parada (todo o
  parte, contado o crédito, con cambio) o la marca como no entregada con su motivo.
- **Vendedor** (permiso `sales.create`): clientes que tocan hoy y su cartera; levanta pedidos
  (el precio final lo pone el servidor con la lista del cliente) y registra visitas sin venta
  (`visitas.create`).
- **Pendientes**: lo que falta mandar, lo enviado (con folio) y lo rechazado (con el motivo).

## Cómo funciona sin señal

1. Al entrar (con señal) se descarga `GET /api/v1/movil/arranque`: catálogo, motivos y el
   trabajo del día. Queda guardado en el teléfono (SQLite; en la versión web, localStorage).
2. Cada acción se guarda como una operación con un **uuid** generado en el teléfono.
3. `POST /api/v1/movil/sincronizar` manda las operaciones en el orden en que se hicieron. El
   servidor guarda el resultado de cada uuid: si una respuesta se pierde y se reenvía, **no se
   aplica dos veces**.
4. Rechazada (regla de negocio, p. ej. crédito excedido) = se muestra y no se reintenta.
   Error del servidor o sin señal = se reintenta sola (al volver la red y cada 2 minutos).

## Configurar

En la pantalla de entrada, **Servidor** es la dirección del backend de la tienda, por ejemplo
`192.168.1.10:3100` (se completa a `http://192.168.1.10:3100/api/v1`). El teléfono debe estar
en la misma red o el servidor publicado en internet.

## Compilar

```
flutter pub get
flutter test
flutter build apk --release      # build/app/outputs/flutter-apk/app-release.apk
flutter build web --release      # para probar en el navegador
```

El APK de release se firma con la llave de depuración (sirve para instalarlo directo). Para
publicarlo en Play Store hay que crear una llave propia (`android/key.properties`).
