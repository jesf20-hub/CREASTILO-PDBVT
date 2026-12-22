const { app, BrowserWindow, dialog, Menu } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const hardware = require('./hardware');

let mainWindow;
let backendProcess;

const isDev = process.env.NODE_ENV === 'development' || process.argv.includes('--dev');

function startBackend() {
  const backendDir = isDev
    ? path.join(__dirname, '..', '..', 'backend')
    : path.join(process.resourcesPath, 'backend');

  const mainFile = path.join(backendDir, 'dist', 'src', 'main.js');

  backendProcess = spawn('node', [mainFile], {
    cwd: backendDir,
    env: { ...process.env, PORT: '3000', ELECTRON_RUN: 'true', ELECTRON: 'true' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  backendProcess.stdout.on('data', (data) => {
    console.log(`[Backend] ${data}`);
  });

  backendProcess.stderr.on('data', (data) => {
    console.error(`[Backend] ${data}`);
  });

  backendProcess.on('close', (code) => {
    console.log(`Backend exited with code ${code}`);
  });
}

function waitForBackend(retries = 30) {
  return new Promise((resolve, reject) => {
    const http = require('http');
    const check = (attempt) => {
      if (attempt >= retries) return reject(new Error('Backend no disponible'));
      const req = http.get('http://localhost:3000/api/v1/health', (res) => {
        if (res.statusCode === 200) return resolve();
        setTimeout(() => check(attempt + 1), 1000);
      });
      req.on('error', () => setTimeout(() => check(attempt + 1), 1000));
      req.end();
    };
    check(0);
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'ERP Abarrotes',
    icon: path.join(__dirname, 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
    show: false,
  });

  const menu = Menu.buildFromTemplate([
    {
      label: 'ERP Abarrotes',
      submenu: [
        { label: 'Recargar', accelerator: 'Ctrl+R', click: () => mainWindow.reload() },
        { label: 'Herramientas Dev', accelerator: 'Ctrl+Shift+I', click: () => mainWindow.webContents.toggleDevTools() },
        { type: 'separator' },
        { label: 'Salir', accelerator: 'Alt+F4', click: () => app.quit() },
      ],
    },
    {
      label: 'Ventana',
      submenu: [
        { label: 'Minimizar', accelerator: 'Ctrl+M', click: () => mainWindow.minimize() },
        { label: 'Pantalla completa', accelerator: 'F11', click: () => mainWindow.setFullScreen(!mainWindow.isFullScreen()) },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  const url = isDev
    ? 'http://localhost:5173'
    : `file://${path.join(__dirname, '..', 'dist', 'index.html')}`;

  mainWindow.loadURL(url);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  startBackend();

  try {
    await waitForBackend();
    console.log('Backend listo');
  } catch (err) {
    console.error('Error al iniciar backend:', err);
    dialog.showErrorBox('Error', 'No se pudo iniciar el servidor backend. La aplicación se cerrará.');
    app.quit();
    return;
  }

  hardware.registrar(() => mainWindow);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (backendProcess) {
    backendProcess.kill();
    backendProcess = null;
  }
  app.quit();
});

app.on('before-quit', () => {
  hardware.detenerBascula();
  if (backendProcess) {
    backendProcess.kill();
    backendProcess = null;
  }
});
