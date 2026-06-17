import { useState, useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, usersApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { User, Save, Key, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';

export default function ProfilePage() {
  const user = useAuthStore((s) => s.user);
  const [profile, setProfile] = useState({ nombre: '', apellidos: '', email: '', telefono: '' });
  const [password, setPassword] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [loadingProfile, setLoadingProfile] = useState(false);

  useEffect(() => {
    if (user) {
      setProfile({
        nombre: user.nombre || '',
        apellidos: user.apellidos || '',
        email: user.email || '',
        telefono: user.telefono || '',
      });
    }
  }, [user]);

  const updateProfile = useMutation({
    mutationFn: (data: typeof profile) => usersApi.update(user!.id, data),
    onSuccess: () => toast.success('Perfil actualizado'),
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error al actualizar perfil'),
  });

  const changePassword = useMutation({
    mutationFn: (data: typeof password) => api.post('/auth/change-password', {
      currentPassword: data.currentPassword,
      newPassword: data.newPassword,
    }),
    onSuccess: () => {
      toast.success('Contraseña actualizada');
      setPassword({ currentPassword: '', newPassword: '', confirmPassword: '' });
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Error al cambiar contraseña'),
  });

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile.mutate(profile);
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.newPassword !== password.confirmPassword) {
      toast.error('Las contraseñas no coinciden');
      return;
    }
    if (password.newPassword.length < 6) {
      toast.error('La contraseña debe tener al menos 6 caracteres');
      return;
    }
    changePassword.mutate(password);
  };

  const initials = `${user?.nombre?.charAt(0) || ''}${user?.apellidos?.charAt(0) || ''}`.toUpperCase();

  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className="page-title">Mi Perfil</h1>

      <div className="flex items-center gap-4 mb-6">
        <div className="w-16 h-16 bg-primary-600 rounded-full flex items-center justify-center text-white text-2xl font-bold">
          {initials || <User className="w-8 h-8" />}
        </div>
        <div>
          <p className="text-lg font-semibold">{user?.nombre} {user?.apellidos}</p>
          <p className="text-sm text-gray-500">{user?.roles?.[0]?.nombre}</p>
        </div>
      </div>

      <div className="card">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <User className="w-5 h-5 text-gray-400" />
          Información Personal
        </h2>
        <form onSubmit={handleProfileSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
              <input
                type="text"
                className="input-field"
                value={profile.nombre}
                onChange={(e) => setProfile({ ...profile, nombre: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Apellidos</label>
              <input
                type="text"
                className="input-field"
                value={profile.apellidos}
                onChange={(e) => setProfile({ ...profile, apellidos: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <input
                type="email"
                className="input-field"
                value={profile.email}
                onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Teléfono</label>
              <input
                type="text"
                className="input-field"
                value={profile.telefono}
                onChange={(e) => setProfile({ ...profile, telefono: e.target.value })}
              />
            </div>
          </div>
          <button type="submit" className="btn-primary flex items-center gap-2" disabled={updateProfile.isPending}>
            {updateProfile.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Guardar Cambios
          </button>
        </form>
      </div>

      <div className="card">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Key className="w-5 h-5 text-gray-400" />
          Cambiar Contraseña
        </h2>
        <form onSubmit={handlePasswordSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Contraseña Actual</label>
            <input
              type="password"
              className="input-field"
              value={password.currentPassword}
              onChange={(e) => setPassword({ ...password, currentPassword: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nueva Contraseña</label>
            <input
              type="password"
              className="input-field"
              value={password.newPassword}
              onChange={(e) => setPassword({ ...password, newPassword: e.target.value })}
              required
              minLength={6}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Confirmar Contraseña</label>
            <input
              type="password"
              className="input-field"
              value={password.confirmPassword}
              onChange={(e) => setPassword({ ...password, confirmPassword: e.target.value })}
              required
            />
          </div>
          <button type="submit" className="btn-primary flex items-center gap-2" disabled={changePassword.isPending}>
            {changePassword.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Key className="w-4 h-4" />}
            Actualizar Contraseña
          </button>
        </form>
      </div>
    </div>
  );
}
