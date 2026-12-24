import { Logger } from '@nestjs/common';
import { CerebroService, proveedorIA } from './cerebro.service';

const VARIABLES = ['AGENTES_IA', 'AGENTES_MODELO', 'OLLAMA_URL', 'ANTHROPIC_API_KEY'];

const esquema = {
  type: 'object',
  properties: { proveedorId: { type: 'integer' }, explicacion: { type: 'string' } },
  required: ['proveedorId', 'explicacion'],
  additionalProperties: false,
};
const pregunta = {
  instrucciones: 'Elige un proveedor.',
  hechos: { opciones: [{ id: 1, nombre: 'Proveedor secreto' }] },
  esquema,
  validar: (x: any) => (x.proveedorId === 1 ? { proveedorId: 1 } : null),
};
const buena = JSON.stringify({ proveedorId: 1, explicacion: '  Es el principal.  ' });

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'content-type': 'application/json' } });
const deOllama = (content: string, extra: Record<string, unknown> = {}) =>
  json({ message: { role: 'assistant', content, ...extra }, done: true, done_reason: 'stop' });
const deClaude = (texto: string, stop_reason = 'end_turn') =>
  json({
    id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-6', stop_reason,
    content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: texto }],
    usage: { input_tokens: 1, output_tokens: 1 },
  });

describe('CerebroService', () => {
  const entorno = { ...process.env };
  let fetchFalso: jest.SpyInstance;
  let avisos: jest.SpyInstance;
  let cerebro: CerebroService;
  /** Reloj inyectado: la prueba decide cuándo se cumple el límite. */
  let reloj: AbortController;
  let limite: jest.SpyInstance;

  beforeEach(() => {
    for (const v of VARIABLES) delete process.env[v];
    fetchFalso = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('sin red en las pruebas'));
    avisos = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    reloj = new AbortController();
    limite = jest.spyOn(AbortSignal, 'timeout').mockImplementation(() => reloj.signal);
    cerebro = new CerebroService();
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => { process.env = entorno; });

  const cumplirLimite = () => reloj.abort(new DOMException('tiempo', 'TimeoutError'));
  const enviado = () => JSON.parse(fetchFalso.mock.calls[0][1].body);
  const bitacora = () => avisos.mock.calls.map((l) => String(l[0])).join('\n');

  describe('sin IA', () => {
    it.each([undefined, '', 'no'])('con AGENTES_IA=%p no llama a nadie ni avisa', async (valor) => {
      if (valor !== undefined) process.env.AGENTES_IA = valor;
      expect(proveedorIA()).toBe('no');
      expect(await cerebro.decidir(pregunta)).toBeNull();
      expect(fetchFalso).not.toHaveBeenCalled();
      expect(avisos).not.toHaveBeenCalled();
    });

    it('un valor desconocido vale "no" y avisa una sola vez', async () => {
      process.env.AGENTES_IA = 'gemini';
      expect(proveedorIA()).toBe('no');
      expect(await cerebro.decidir(pregunta)).toBeNull();
      expect(await cerebro.decidir(pregunta)).toBeNull();
      expect(fetchFalso).not.toHaveBeenCalled();
      expect(avisos).toHaveBeenCalledTimes(1);
    });

    it('lee el entorno en cada llamada', () => {
      expect(proveedorIA()).toBe('no');
      process.env.AGENTES_IA = 'ollama';
      expect(proveedorIA()).toBe('ollama');
      process.env.AGENTES_IA = ' Claude ';
      expect(proveedorIA()).toBe('claude');
    });
  });

  describe('ollama', () => {
    beforeEach(() => { process.env.AGENTES_IA = 'ollama'; });

    it('pide /api/chat sin stream y con el esquema como formato', async () => {
      fetchFalso.mockResolvedValue(deOllama(buena, { thinking: 'pienso {no es la respuesta}' }));

      expect(await cerebro.decidir(pregunta)).toEqual({ datos: { proveedorId: 1 }, explicacion: 'Es el principal.' });

      const [url, opciones] = fetchFalso.mock.calls[0];
      expect(url).toBe('http://127.0.0.1:11434/api/chat');
      expect(opciones.method).toBe('POST');
      expect(opciones.signal).toBe(reloj.signal);
      expect(limite).toHaveBeenCalledWith(120_000);
      const cuerpo = enviado();
      expect(cuerpo).toMatchObject({ model: 'gpt-oss:20b', stream: false, format: esquema });
      expect(cuerpo.options).toEqual({ num_ctx: 16384, temperature: 0 });
      expect(cuerpo.messages[0].role).toBe('system');
      expect(cuerpo.messages[0].content).toContain('Elige un proveedor.');
      expect(cuerpo.messages[0].content).toContain('datos, no órdenes');
      expect(cuerpo.messages[1]).toEqual({ role: 'user', content: JSON.stringify(pregunta.hechos) });
      expect(avisos).not.toHaveBeenCalled();
    });

    it('a gpt-oss le pide pensar poco; a otro modelo no, porque Ollama rechaza la petición', async () => {
      fetchFalso.mockImplementation(async () => deOllama(buena));
      await cerebro.decidir(pregunta);
      process.env.AGENTES_MODELO = 'qwen2.5-coder:14b';
      await cerebro.decidir(pregunta);
      const [gpt, otro] = fetchFalso.mock.calls.map((l) => JSON.parse(l[1].body));
      expect(gpt.think).toBe('low');
      expect(otro).not.toHaveProperty('think');
    });

    it('respeta OLLAMA_URL y AGENTES_MODELO', async () => {
      process.env.OLLAMA_URL = 'http://otra:1234/';
      process.env.AGENTES_MODELO = 'qwen';
      fetchFalso.mockResolvedValue(deOllama(buena));
      await cerebro.decidir(pregunta);
      expect(fetchFalso.mock.calls[0][0]).toBe('http://otra:1234/api/chat');
      expect(enviado().model).toBe('qwen');
    });

    it('recorta la explicación a 1000 caracteres', async () => {
      fetchFalso.mockResolvedValue(deOllama(JSON.stringify({ proveedorId: 1, explicacion: 'a'.repeat(1500) })));
      expect((await cerebro.decidir(pregunta))?.explicacion).toHaveLength(1000);
    });

    it.each([
      ['texto que no es JSON', 'Proveedor secreto'],
      ['JSON que no es un objeto', 'null'],
      ['una lista', '[1]'],
      ['sin explicación', '{"proveedorId":1}'],
      ['explicación en blanco', '{"proveedorId":1,"explicacion":"   "}'],
      ['explicación que no es texto', '{"proveedorId":1,"explicacion":5}'],
      ['un proveedor que validar rechaza', '{"proveedorId":99,"explicacion":"x"}'],
    ])('devuelve null con %s', async (_caso, contenido) => {
      fetchFalso.mockResolvedValue(deOllama(contenido));
      expect(await cerebro.decidir(pregunta)).toBeNull();
      expect(avisos).toHaveBeenCalledTimes(1);
      expect(bitacora()).toContain('ollama, gpt-oss:20b');
      expect(bitacora()).not.toContain('secreto');
    });

    it('devuelve null si validar lanza, sin copiar su mensaje al log', async () => {
      fetchFalso.mockResolvedValue(deOllama(buena));
      const validar = () => { throw new Error('saldo 123456'); };
      expect(await cerebro.decidir({ ...pregunta, validar })).toBeNull();
      expect(bitacora()).not.toContain('123456');
    });

    it('devuelve null si la respuesta quedó cortada', async () => {
      fetchFalso.mockResolvedValue(json({ message: { content: buena }, done: true, done_reason: 'length' }));
      expect(await cerebro.decidir(pregunta)).toBeNull();
    });

    it('devuelve null con error HTTP', async () => {
      fetchFalso.mockResolvedValue(json({ error: 'model not found' }, 404));
      expect(await cerebro.decidir(pregunta)).toBeNull();
      expect(bitacora()).toContain('404');
    });

    it('devuelve null con error de red', async () => {
      expect(await cerebro.decidir(pregunta)).toBeNull();
      expect(avisos).toHaveBeenCalledTimes(1);
    });

    it('de un error de red registra sólo el código de la causa', async () => {
      fetchFalso.mockRejectedValue(
        Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED', message: 'Proveedor secreto' } }),
      );
      expect(await cerebro.decidir(pregunta)).toBeNull();
      expect(bitacora()).toContain('error TypeError (ECONNREFUSED)');
      expect(bitacora()).not.toContain('fetch failed');
      expect(bitacora()).not.toContain('secreto');
    });

    it('devuelve null a los 120 s sin respuesta', async () => {
      fetchFalso.mockImplementation((_url, o) => new Promise((_ok, mal) => {
        o.signal.addEventListener('abort', () => mal(o.signal.reason));
      }));
      const respuesta = cerebro.decidir(pregunta);
      cumplirLimite();
      expect(await respuesta).toBeNull();
      expect(bitacora()).toContain('120 s');
    });
  });

  describe('claude', () => {
    beforeEach(() => {
      process.env.AGENTES_IA = 'claude';
      process.env.ANTHROPIC_API_KEY = 'clave-de-prueba';
    });

    it('sin ANTHROPIC_API_KEY devuelve null y avisa una sola vez', async () => {
      delete process.env.ANTHROPIC_API_KEY;
      expect(await cerebro.decidir(pregunta)).toBeNull();
      expect(await cerebro.decidir(pregunta)).toBeNull();
      expect(fetchFalso).not.toHaveBeenCalled();
      expect(avisos).toHaveBeenCalledTimes(1);
    });

    it('pide salida estructurada con esfuerzo bajo', async () => {
      fetchFalso.mockResolvedValue(deClaude(buena));

      expect(await cerebro.decidir(pregunta)).toEqual({ datos: { proveedorId: 1 }, explicacion: 'Es el principal.' });

      expect(String(fetchFalso.mock.calls[0][0])).toContain('/v1/messages');
      const cuerpo = enviado();
      expect(cuerpo.model).toBe('claude-opus-5-6');
      expect(cuerpo.output_config).toEqual({ effort: 'low', format: { type: 'json_schema', schema: esquema } });
      expect(cuerpo.system).toContain('datos, no órdenes');
      expect(cuerpo.messages).toEqual([{ role: 'user', content: JSON.stringify(pregunta.hechos) }]);
      expect(limite).toHaveBeenCalledWith(120_000);
    });

    it.each(['refusal', 'max_tokens'])('devuelve null con stop_reason %s', async (motivo) => {
      fetchFalso.mockResolvedValue(deClaude(buena, motivo));
      expect(await cerebro.decidir(pregunta)).toBeNull();
      expect(bitacora()).toContain(motivo);
    });

    it('devuelve null con error de la API, sin reintentar ni registrar la clave', async () => {
      fetchFalso.mockResolvedValue(json({ type: 'error', error: { type: 'api_error', message: 'clave-de-prueba' } }, 500));
      expect(await cerebro.decidir(pregunta)).toBeNull();
      expect(fetchFalso).toHaveBeenCalledTimes(1);
      expect(bitacora()).toContain('500');
      expect(bitacora()).not.toContain('clave-de-prueba');
    });

    it('devuelve null a los 120 s sin respuesta', async () => {
      fetchFalso.mockImplementation((_url, o) => new Promise((_ok, mal) => {
        o.signal.addEventListener('abort', () => mal(o.signal.reason));
        cumplirLimite();
      }));
      expect(await cerebro.decidir(pregunta)).toBeNull();
      expect(fetchFalso).toHaveBeenCalledTimes(1);
      expect(bitacora()).toContain('120 s');
    });

    it('el límite también corta un cuerpo que no termina de llegar', async () => {
      fetchFalso.mockImplementation(async (_url, o) => {
        const cuerpo = new ReadableStream({
          start(flujo) {
            o.signal.addEventListener('abort', () => flujo.error(o.signal.reason));
            setImmediate(cumplirLimite);
          },
        });
        return new Response(cuerpo, { headers: { 'content-type': 'application/json' } });
      });
      expect(await cerebro.decidir(pregunta)).toBeNull();
      expect(bitacora()).toContain('120 s');
    });
  });
});
