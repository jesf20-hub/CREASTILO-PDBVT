---
name: erp-funcionalidad
description: Guía para extender el ERP con nuevos módulos, endpoints, páginas, y funcionalidades
license: MIT
metadata:
  module: funcionalidad
---

# ERP Funcionalidad — Guía de Extensión

## Arquitectura de Módulos (Backend)

Cada módulo sigue el patrón NestJS estándar:

```
backend/src/<modulo>/
├── dto/
│   └── <modulo>.dto.ts          # DTOs con class-validator
├── <modulo>.controller.ts        # Rutas con decoradores Swagger
├── <modulo>.service.ts           # Lógica de negocio
└── <modulo>.module.ts            # Registro del módulo
```

### Pasos para crear un nuevo módulo backend:
1. Crear carpeta `backend/src/<nombre>/`
2. Crear `dto/<nombre>.dto.ts` con DTOs
3. Crear `<nombre>.service.ts` con la lógica
4. Crear `<nombre>.controller.ts` con endpoints
5. Crear `<nombre>.module.ts`
6. Registrar en `app.module.ts`
7. Si requiere nuevas tablas, agregar modelo en `prisma/schema.prisma` y ejecutar `npx prisma db push`

### Convenciones de controller:
- Usar decoradores `@ApiTags`, `@ApiOperation`, `@ApiBearerAuth`
- Guard: `@UseGuards(JwtAuthGuard, PermissionsGuard)`
- Permisos: `@Permissions('recurso.accion')` en cada endpoint
- Usuario actual: `@CurrentUser('id') userId: number`

### Convenciones de service:
- Inyectar `PrismaService` en constructor
- Usar `$transaction` para operaciones multi-tabla
- Lanzar `NotFoundException`, `BadRequestException` según corresponda
- No exponer errores internos al cliente

## Arquitectura de Páginas (Frontend)

### Pasos para crear una nueva página:
1. Crear archivo en `frontend/src/pages/<categoria>/<Nombre>Page.tsx`
2. Importar APIs desde `@/services/api`
3. Usar `useQuery` y `useMutation` de TanStack React Query
4. Seguir el patrón de la página existente más similar
5. Registrar ruta en `App.tsx`
6. Agregar navegación en `Sidebar.tsx`

### Convenciones de página:
- Estado: `const [page, setPage] = useState(1)` para paginación
- Queries: `useQuery({ queryKey: ['recurso', page, filtros], queryFn: () => api.list(params) })`
- Mutations: `useMutation({ mutationFn, onSuccess: invalidateQueries })`
- Tabla: `<div className="card p-0 overflow-hidden"><table className="w-full">...`
- Modal: Patrón overlay con `fixed inset-0 bg-black/50`
- Paginación: Botones Anterior/Siguiente con deshabilitado en extremos

## Patrones de API (api.ts)

Cada API sigue el patrón:
```typescript
export const recursoApi = {
  list: (params?: any) => api.get('/recurso', { params }),
  get: (id: number) => api.get(`/recurso/${id}`),
  create: (data: any) => api.post('/recurso', data),
  update: (id: number, data: any) => api.put(`/recurso/${id}`, data),
  remove: (id: number) => api.delete(`/recurso/${id}`),
};
```

## Prisma Schema

### Agregar un nuevo modelo:
```prisma
model NuevoModelo {
  id        Int   @id @default(autoincrement())
  campo     String   @db.VarChar(100)
  monto     Decimal  @default(0) @db.Decimal(18, 2)
  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")

  @@map("nuevos_modelos")
}
```

### Reglas:
- Nombres de tabla en snake_case con `@@map`
- Campos con `@map` para snake_case en BD
- Usar `@db.VarChar` en vez de String sin anotación para control de tamaño
- Decimal con `(18, 2)` para montos, `(18, 4)` para cantidades/precios unitarios
- Timestamps: `createdAt`, `updatedAt` con `@map`
- Relaciones siempre con `@relation` completo (fields + references)

## Sidebar - Agregar Navegación

```typescript
// Item simple:
{ to: '/ruta', icon: Icono, label: 'Etiqueta' },

// Grupo con hijos:
{
  icon: Icono, label: 'Grupo',
  children: [
    { to: '/ruta/hijo1', icon: Icono1, label: 'Hijo 1' },
    { to: '/ruta/hijo2', icon: Icono2, label: 'Hijo 2' },
  ],
},
```

## Pruebas y Compilación

Siempre verificar antes de terminar:
1. `npm run build` tanto en backend como frontend
2. No debe haber errores de TypeScript
3. Verificar que las nuevas rutas no choquen con existentes
