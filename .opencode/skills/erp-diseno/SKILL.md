---
name: erp-diseno
description: Mejora el diseño y experiencia de usuario del ERP: UI consistente, componentes, responsive, flujos
license: MIT
metadata:
  module: diseno
---

# ERP Diseño — Guía de UI/UX

## Patrones de Componentes
- **Cards**: Usar `className="card"` para contenedores con padding y sombra consistente. Espaciado vertical con `space-y-6` en secciones.
- **Tablas**: Usar `card p-0 overflow-hidden`. Cabecera con `<thead className="bg-gray-50 border-b">`. Celdas con padding `px-4 py-3`. Alternar colores en hover con `hover:bg-gray-50`.
- **Formularios**: Labels con `block text-sm font-medium text-gray-700 mb-1`. Inputs con `input-field`. Grid responsive `grid grid-cols-1 md:grid-cols-2 gap-4`.
- **Botones**: `btn-primary` (azul relleno), `btn-secondary` (gris borde), `btn-danger` (rojo). Tamaños: normal o `text-xs py-1` para compacto.
- **Badges**: `badge-success`, `badge-warning`, `badge-danger`, `badge-info`, `badge-gray`. Para mostrar estatus en tablas.
- **Modales**: Fondo `fixed inset-0 bg-black/50 flex items-center justify-center z-50`. Contenido `bg-white rounded-xl p-6 w-full max-w-sm`. Cerrar al hacer clic fuera.

## Colores y Tema
- **Primario**: `#2563eb` (blue-600 de Tailwind). Usar clases `bg-primary-600`, `text-primary-600`, `border-primary-600`.
- **Sidebar**: Fondo oscuro `bg-sidebar` / `#1e293b`. Hover `bg-sidebar-hover` / `#334155`. Texto en gris claro `text-gray-300`.
- **Estados**: Verde (`badge-success`) para activo/completado. Rojo (`badge-danger`) para cancelado/vencido. Amarillo (`badge-warning`) para pendiente. Azul (`badge-info`) para informativo.
- **Tipografía**: Títulos con `page-title` (text-xl font-bold). Tablas con `text-sm`. Números monetarios con `font-mono` para alineación.

## Responsive
- **Grids**: Usar `grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4` según necesidad.
- **Tablas**: En mobile, considerar vista de cards en lugar de tabla horizontal para conjuntos de datos pequeños (<10 columnas).
- **Sidebar**: En mobile (<768px), la sidebar debe colapsarse a iconos o usar menú hamburguesa.
- **Modales**: `w-full max-w-sm` en mobile, `max-w-lg` o `max-w-2xl` en desktop para modales más grandes.

## Flujos de Usuario
- **Confirmación**: Toda acción destructiva (cancelar venta, eliminar registro) debe pedir confirmación con `confirm()` o modal de confirmación.
- **Feedback**: Usar `react-hot-toast` para notificaciones. Success en verde `toast.success()`. Error en rojo `toast.error()`.
- **Loading**: Mostrar estado de carga en botones (`disabled={mutation.isPending}` + cambiar texto). Usar spinner en cargas iniciales.
- **Paginación**: Siempre incluir paginación en listas con más de 20 registros. Mostrar "Pág X de Y (N total)".
- **Búsqueda**: Inputs de búsqueda con debounce (300ms). Dropdown de resultados con `absolute z-10 bg-white border rounded-lg shadow-lg`.

## Accesibilidad
- **Labels**: Todos los inputs deben tener `<label>` asociado. Placeholders no sustituyen labels.
- **Contraste**: Texto principal en `text-gray-900` o `text-gray-700`. Texto secundario en `text-gray-500`.
- **Focus**: Mantener outline visible en inputs con foco (no eliminar `outline-none` sin alternativa).
- **Títulos de página**: Cada página debe tener un `<h1 className="page-title">` descriptivo.

## Estructura de Página
```tsx
export default function MiPagina() {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Título</h1>
        <button className="btn-primary">Acción</button>
      </div>
      {/* contenido */}
    </div>
  );
}
```
