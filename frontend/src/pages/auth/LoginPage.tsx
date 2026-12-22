import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { api } from '@/services/api';
import { Package, Eye, EyeOff, Mail, Key, ArrowLeft, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [needs2FA, setNeeds2FA] = useState(false);
  const [totpToken, setTotpToken] = useState('');
  const [showForgot, setShowForgot] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const login = useAuthStore((s) => s.login);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return toast.error('Ingrese usuario y contraseña');
    if (needs2FA && !totpToken.trim()) return toast.error('Ingrese el código de su app de autenticación');
    setLoading(true);
    try {
      await login(username, password, needs2FA ? totpToken.trim() : undefined);
      if (rememberMe) localStorage.setItem('rememberedUser', username);
      else localStorage.removeItem('rememberedUser');
      toast.success('Bienvenido');
      navigate('/');
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Error al iniciar sesion';
      if (msg === '2FA_REQUIRED') {
        setNeeds2FA(true);
        toast('Ingrese el código de 6 dígitos de su app de autenticación', { icon: '🔐' });
      } else if (msg.includes('bloqueado')) {
        toast.error('Usuario bloqueado. Intente mas tarde.');
      } else {
        toast.error(needs2FA ? 'Código 2FA inválido' : msg);
      }
    } finally { setLoading(false); }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail.trim()) return toast.error('Ingrese email o usuario');
    setForgotLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { email: forgotEmail });
      toast.success('Token generado. Revisa la respuesta.');
      setResetToken(data?.resetToken || '');
      setShowForgot(false);
      setShowReset(true);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Error');
    } finally { setForgotLoading(false); }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetToken || !newPassword) return toast.error('Complete todos los campos');
    if (newPassword.length < 6) return toast.error('Minimo 6 caracteres');
    setResetLoading(true);
    try {
      await api.post('/auth/reset-password', { token: resetToken, newPassword });
      toast.success('Contraseña restablecida. Inicie sesion.');
      setShowReset(false);
      setResetToken(''); setNewPassword('');
      setUsername(forgotEmail);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Error');
    } finally { setResetLoading(false); }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-900 via-primary-800 to-primary-600 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-white/10 rounded-2xl mb-4">
            <Package className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-white">ERP Abarrotes</h1>
          <p className="text-primary-200 mt-2">Sistema de Gestion Comercial</p>
        </div>

        <form onSubmit={handleSubmit} className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl p-8">
          <h2 className="text-xl font-semibold mb-6 text-gray-900 dark:text-white">Iniciar Sesion</h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Usuario o Email</label>
              <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} className="input-field" placeholder="usuario@empresa.com" autoFocus />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Contraseña</label>
              <div className="relative">
                <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} className="input-field pr-10" placeholder="••••••••" />
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            {needs2FA && (
              <div>
                <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  <ShieldCheck className="w-4 h-4 text-primary-600" /> Código de autenticación (2FA)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={totpToken}
                  onChange={(e) => setTotpToken(e.target.value.replace(/\D/g, ''))}
                  className="input-field font-mono tracking-widest text-center"
                  placeholder="000000"
                  autoFocus
                />
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Abra su app de autenticación (Google Authenticator, Authy) y escriba el código de 6 dígitos.</p>
              </div>
            )}
            <div className="flex justify-between items-center">
              <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400 cursor-pointer">
                <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} className="rounded" />
                Recordarme
              </label>
              <button type="button" onClick={() => { setShowForgot(true); setForgotEmail(username); }} className="text-sm text-primary-600 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300 font-medium">
                ¿Olvidaste tu contraseña?
              </button>
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full py-3">
              {loading ? 'Iniciando sesion...' : needs2FA ? 'Verificar y entrar' : 'Iniciar Sesion'}
            </button>
          </div>
        </form>

        <p className="text-center text-primary-200 text-sm mt-6">
          ERP Comercializadora de Abarrotes v1.0
        </p>
        <p className="text-center mt-4">
          <a href="/tienda" className="text-white hover:text-primary-200 text-sm font-medium underline underline-offset-4 transition-colors">
            Ver Tienda
          </a>
        </p>
      </div>

      {/* FORGOT PASSWORD MODAL */}
      {showForgot && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowForgot(false)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl p-8 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-6"><Mail className="w-6 h-6 text-primary-600" /><h3 className="text-lg font-semibold dark:text-white">Recuperar Contraseña</h3></div>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">Ingresa tu email o usuario para recibir un token de recuperacion.</p>
            <form onSubmit={handleForgot} className="space-y-4">
              <input type="text" value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} placeholder="Email o usuario" className="input-field" autoFocus />
              <button type="submit" disabled={forgotLoading} className="btn-primary w-full">{forgotLoading ? 'Enviando...' : 'Enviar Token'}</button>
            </form>
            <button onClick={() => setShowForgot(false)} className="text-sm text-gray-500 dark:text-gray-400 mt-4 hover:text-gray-700 dark:hover:text-gray-300">Cancelar</button>
          </div>
        </div>
      )}

      {/* RESET PASSWORD MODAL */}
      {showReset && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowReset(false)}>
          <div className="bg-white dark:bg-gray-800 rounded-2xl p-8 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-6"><Key className="w-6 h-6 text-green-600" /><h3 className="text-lg font-semibold dark:text-white">Nueva Contraseña</h3></div>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">Ingresa el token recibido y tu nueva contraseña.</p>
            <form onSubmit={handleReset} className="space-y-4">
              <input type="text" value={resetToken} onChange={(e) => setResetToken(e.target.value)} placeholder="Token de recuperacion" className="input-field font-mono" autoFocus />
              <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Nueva contraseña (min 6 caracteres)" className="input-field" />
              <button type="submit" disabled={resetLoading} className="btn-primary w-full">{resetLoading ? 'Restableciendo...' : 'Restablecer Contraseña'}</button>
            </form>
            <button onClick={() => setShowReset(false)} className="text-sm text-gray-500 dark:text-gray-400 mt-4 hover:text-gray-700 dark:hover:text-gray-300 flex items-center gap-1"><ArrowLeft className="w-3 h-3" /> Volver al login</button>
          </div>
        </div>
      )}
    </div>
  );
}
