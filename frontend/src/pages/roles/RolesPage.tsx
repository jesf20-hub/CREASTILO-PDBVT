import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { rolesApi } from '@/services/api';
import { Plus, Shield, Save } from 'lucide-react';
import toast from 'react-hot-toast';

export default function RolesPage() {
  const [showCreate, setShowCreate] = useState(false);
  const [editPermisosId, setEditPermisosId] = useState<number | null>(null);
  const [formNombre, setFormNombre] = useState('');
  const [formDescripcion, setFormDescripcion] = useState('');
  const [selectedPermisos, setSelectedPermisos] = useState<number[]>([]);
  const [grupoFiltro, setGrupoFiltro] = useState('');
  const queryClient = useQueryClient();

  const { data: roles } = useQuery({
    queryKey: ['roles'],
    queryFn: () => rolesApi.list().then((r) => r.data),
  });

  const { data: permisos } = useQuery({
    queryKey: ['permisos'],
    queryFn: () => rolesApi.permisosAll().then((r) => r.data),
    enabled: editPermisosId !== null,
  });

  const { data: rolDetail } = useQuery({
    queryKey: ['rol', editPermisosId],
    queryFn: () => rolesApi.get(editPermisosId!).then((r) => r.data),
    enabled: editPermisosId !== null,
  });

  const createMutation = useMutation({
    mutationFn: (d: any) => rolesApi.create(d),
    onSuccess: () => { toast.success('Rol creado'); setShowCreate(false); setFormNombre(''); setFormDescripcion(''); queryClient.invalidateQueries({ queryKey: ['roles'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const assignMutation = useMutation({
    mutationFn: ({ id, permisoIds }: { id: number; permisoIds: number[] }) => rolesApi.assignPermisos(id, permisoIds),
    onSuccess: () => { toast.success('Permisos actualizados'); queryClient.invalidateQueries({ queryKey: ['roles'] }); },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error'),
  });

  const openPermisos = (rolId: number) => {
    setEditPermisosId(rolId);
  };

  const permisosAgrupados = permisos?.reduce((acc: any, p: any) => {
    if (!acc[p.recurso]) acc[p.recurso] = [];
    acc[p.recurso].push(p);
    return acc;
  }, {}) || {};

  const grupos = Object.keys(permisosAgrupados).filter((g) => !grupoFiltro || g.includes(grupoFiltro));

  const togglePermiso = (permisoId: number) => {
    setSelectedPermisos((prev) =>
      prev.includes(permisoId) ? prev.filter((id) => id !== permisoId) : [...prev, permisoId],
    );
  };

  const handleAssign = () => {
    if (!editPermisosId) return;
    assignMutation.mutate({ id: editPermisosId, permisoIds: selectedPermisos });
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="page-title">Roles y Permisos</h1>
        <button onClick={() => setShowCreate(true)} className="btn-primary flex items-center gap-2"><Plus className="w-4 h-4" /> Nuevo Rol</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {roles?.map((r: any) => (
          <div key={r.id} className="card">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 bg-primary-100 rounded-lg flex items-center justify-center"><Shield className="w-5 h-5 text-primary-600" /></div>
              <div>
                <h3 className="font-semibold">{r.nombre}</h3>
                <p className="text-xs text-gray-500">{r._count.usuarios} usuarios · {r._count.permisos} permisos</p>
              </div>
            </div>
            {r.descripcion && <p className="text-sm text-gray-600 mb-3">{r.descripcion}</p>}
            <button onClick={() => openPermisos(r.id)} className="btn-secondary text-sm w-full">Editar Permisos</button>
          </div>
        ))}
      </div>

      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowCreate(false)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-4">Nuevo Rol</h3>
            <div className="space-y-3">
              <input type="text" placeholder="Nombre del rol" value={formNombre} onChange={(e) => setFormNombre(e.target.value)} className="input-field" />
              <textarea placeholder="Descripción (opcional)" value={formDescripcion} onChange={(e) => setFormDescripcion(e.target.value)} className="input-field" rows={3} />
              <button onClick={() => { if (!formNombre) return toast.error('Nombre requerido'); createMutation.mutate({ nombre: formNombre, descripcion: formDescripcion }); }} className="btn-primary w-full" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Creando...' : 'Crear Rol'}
              </button>
            </div>
          </div>
        </div>
      )}

      {editPermisosId && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setEditPermisosId(null)}>
          <div className="bg-white rounded-xl p-6 w-full max-w-2xl max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-2">Permisos - {rolDetail?.nombre}</h3>
            <input type="text" placeholder="Filtrar módulo..." value={grupoFiltro} onChange={(e) => setGrupoFiltro(e.target.value)} className="input-field mb-4" />

            {grupos.map((grupo) => (
              <div key={grupo} className="mb-4">
                <h4 className="text-sm font-medium text-gray-700 uppercase mb-2">{grupo}</h4>
                <div className="flex flex-wrap gap-2">
                  {permisosAgrupados[grupo].map((p: any) => {
                    const isSelected = selectedPermisos.includes(p.id) || rolDetail?.permisos?.some((rp: any) => rp.permisoId === p.id || rp.permiso?.id === p.id);
                    return (
                      <button
                        key={p.id}
                        onClick={() => togglePermiso(p.id)}
                        className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                          isSelected ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-gray-600 border-gray-300 hover:border-primary-400'
                        }`}
                      >
                        {p.accion}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            <div className="flex gap-2 mt-4">
              <button onClick={handleAssign} className="btn-primary flex items-center gap-2" disabled={assignMutation.isPending}>
                <Save className="w-4 h-4" /> {assignMutation.isPending ? 'Guardando...' : 'Guardar Permisos'}
              </button>
              <button onClick={() => setEditPermisosId(null)} className="btn-secondary">Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
