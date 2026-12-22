// Equipo de la caja en la app de escritorio (Fase 4, ADR-014): impresión sin ventana,
// cajón de dinero y báscula por puerto serie. Sin módulos nativos: PowerShell hace lo de
// Windows (winspool para el pulso del cajón, System.IO.Ports para la báscula).
const { BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { spawn, execFile } = require('child_process');

// Empaquetado, los .ps1 quedan fuera del asar (asarUnpack en package.json).
const DIR = path.join(__dirname, 'hardware').replace('app.asar', 'app.asar.unpacked');
const BAUDIOS = [1200, 2400, 4800, 9600, 19200, 38400];
const COMANDOS = ['', 'P', 'W', 'ENQ'];
const nombreImpresora = (v) => (typeof v === 'string' && v.length <= 200 && !/[\r\n\0]/.test(v) ? v : '');

function powershell(script, env = {}, timeout = 20000) {
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(DIR, script)],
      { env: { ...process.env, ...env }, timeout, windowsHide: true },
      (err, stdout, stderr) => (err ? reject(new Error((stderr || err.message).trim().split('\n').pop())) : resolve(stdout)));
  });
}

let bascula = null;

function detenerBascula() {
  if (bascula) { bascula.kill(); bascula = null; }
}

function registrar(getWindow) {
  ipcMain.handle('hw:impresoras', async () => {
    const win = getWindow();
    if (!win) return [];
    const lista = await win.webContents.getPrintersAsync();
    return lista.map((p) => ({ nombre: p.name, descripcion: p.displayName || p.name, predeterminada: !!p.isDefault }));
  });

  // Imprime HTML sin preguntar, en la impresora indicada (vacía = predeterminada).
  ipcMain.handle('hw:imprimir', async (_e, o) => {
    const html = typeof o?.html === 'string' ? o.html : '';
    if (!html || html.length > 2_000_000) throw new Error('Nada que imprimir');
    const copias = Math.min(Math.max(Number(o?.copias) || 1, 1), 5);
    const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
    try {
      await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
      // Deja correr scripts de la página (códigos de barras) antes de imprimir.
      await new Promise((r) => setTimeout(r, Number(o?.esperaMs) > 0 ? Math.min(Number(o.esperaMs), 3000) : 150));
      await new Promise((resolve, reject) => {
        win.webContents.print(
          { silent: true, printBackground: true, deviceName: nombreImpresora(o?.impresora), copies: copias, margins: { marginType: 'none' } },
          (ok, motivo) => (ok ? resolve() : reject(new Error(motivo || 'La impresora no respondió'))),
        );
      });
      return { ok: true };
    } finally {
      win.destroy();
    }
  });

  ipcMain.handle('hw:cajon', async (_e, impresora) => {
    const out = await powershell('cajon.ps1', { ERP_IMPRESORA: nombreImpresora(impresora) });
    return { ok: true, impresora: out.trim().replace(/^OK\s*/, '') };
  });

  ipcMain.handle('hw:puertos', async () => (await powershell('puertos.ps1')).split(/\r?\n/).map((s) => s.trim()).filter(Boolean));

  // Arranca la lectura de la báscula; manda cada línea cruda a la ventana.
  ipcMain.handle('hw:bascula-iniciar', async (e, o) => {
    const puerto = String(o?.puerto ?? '').toUpperCase();
    const baudios = Number(o?.baudios ?? 9600);
    const comando = String(o?.comando ?? '');
    if (!/^COM\d{1,3}$/.test(puerto)) throw new Error('Puerto no válido');
    if (!BAUDIOS.includes(baudios)) throw new Error('Baudios no válidos');
    if (!COMANDOS.includes(comando)) throw new Error('Comando no válido');
    detenerBascula();
    const destino = e.sender;
    const enviar = (d) => { if (!destino.isDestroyed()) destino.send('hw:bascula', d); };
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(DIR, 'bascula.ps1')], {
      env: { ...process.env, ERP_PUERTO: puerto, ERP_BAUDIOS: String(baudios), ERP_COMANDO: comando }, windowsHide: true,
    });
    bascula = p;
    let resto = '';
    p.stdout.on('data', (buf) => {
      resto += buf.toString('latin1');
      const lineas = resto.split(/\r\n|\r|\n/);
      resto = lineas.pop() ?? '';
      if (resto.length > 200) resto = '';
      for (const l of lineas) {
        if (l === '#CONECTADO') enviar({ estado: 'conectada' });
        else if (l.trim()) enviar({ linea: l });
      }
    });
    let error = '';
    p.stderr.on('data', (b) => { error += b.toString(); });
    p.on('exit', () => {
      if (bascula === p) bascula = null;
      enviar({ estado: 'desconectada', error: error.trim().split('\n').pop() || undefined });
    });
    return { ok: true };
  });

  ipcMain.handle('hw:bascula-detener', async () => { detenerBascula(); return { ok: true }; });
}

module.exports = { registrar, detenerBascula };
