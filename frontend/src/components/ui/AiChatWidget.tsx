import { useState, useRef, useEffect } from 'react';
import { api } from '@/services/api';
import { MessageCircle, X, Send, Bot, User, Sparkles } from 'lucide-react';

export default function AiChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<{ role: string; text: string; data?: any }[]>([
    { role: 'bot', text: 'Hola! Soy tu asistente ERP. Preguntame: ventas de hoy, mejor cliente, productos agotados, cuentas por cobrar, utilidad del mes...' },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);

  const send = async () => {
    if (!input.trim() || loading) return;
    const q = input.trim();
    setMessages((m) => [...m, { role: 'user', text: q }]);
    setInput('');
    setLoading(true);
    try {
      const { data } = await api.post('/ai/chat', { question: q });
      let text = data?.answer || 'No entendi. Intenta: ventas de hoy, mejor cliente, productos agotados...';
      if (data?.type === 'data' && data?.data) {
        text += '\n\n📊 Datos: ' + JSON.stringify(data.data, null, 0).replace(/[{}"]/g, '').replace(/,/g, ', ');
      }
      setMessages((m) => [...m, { role: 'bot', text, data: data?.data }]);
    } catch { setMessages((m) => [...m, { role: 'bot', text: 'Error al consultar. Intenta de nuevo.' }]); }
    finally { setLoading(false); }
  };

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="fixed bottom-6 right-6 bg-primary-600 text-white p-4 rounded-full shadow-xl hover:bg-primary-700 transition-all z-50 flex items-center gap-2 group">
        <Sparkles className="w-6 h-6 group-hover:animate-pulse" />
        <span className="hidden group-hover:inline text-sm font-medium pr-1">AI Assistant</span>
      </button>
    );
  }

  return (
    <div className="fixed bottom-6 right-6 w-96 bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 z-50 flex flex-col max-h-[550px]">
      <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-gray-700 bg-gradient-to-r from-primary-600 to-primary-700 rounded-t-2xl">
        <div className="flex items-center gap-3 text-white">
          <Bot className="w-6 h-6" />
          <div><h3 className="font-semibold text-sm">AI Assistant ERP</h3><p className="text-xs opacity-80">Consultas inteligentes</p></div>
        </div>
        <button onClick={() => setOpen(false)} className="text-white/70 hover:text-white"><X className="w-5 h-5" /></button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[300px]">
        {messages.map((m, i) => (
          <div key={i} className={`flex gap-2 ${m.role === 'user' ? 'justify-end' : ''}`}>
            {m.role === 'bot' && <Bot className="w-6 h-6 mt-1 text-primary-600 flex-shrink-0" />}
            <div className={`p-3 rounded-xl text-sm max-w-[85%] ${m.role === 'user' ? 'bg-primary-600 text-white rounded-br-sm' : 'bg-gray-100 dark:bg-gray-700 rounded-bl-sm'}`}>
              <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>
            </div>
            {m.role === 'user' && <div className="w-6 h-6 mt-1 bg-gray-400 rounded-full flex items-center justify-center flex-shrink-0"><User className="w-4 h-4 text-white" /></div>}
          </div>
        ))}
        {loading && <div className="flex gap-2"><Bot className="w-6 h-6 text-primary-600" /><div className="bg-gray-100 dark:bg-gray-700 p-3 rounded-xl text-sm">Pensando...</div></div>}
      </div>

      <div className="p-3 border-t border-gray-100 dark:border-gray-700 flex gap-2">
        <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder="Pregunta algo..." className="input-field flex-1 text-sm" />
        <button onClick={send} disabled={loading} className="bg-primary-600 text-white p-2 rounded-lg hover:bg-primary-700"><Send className="w-5 h-5" /></button>
      </div>
    </div>
  );
}
