const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  isElectron: true,
  // Equipo de la caja (ADR-014): ver electron/hardware.js.
  hardware: {
    impresoras: () => ipcRenderer.invoke('hw:impresoras'),
    imprimir: (o) => ipcRenderer.invoke('hw:imprimir', o),
    abrirCajon: (impresora) => ipcRenderer.invoke('hw:cajon', impresora),
    puertos: () => ipcRenderer.invoke('hw:puertos'),
    basculaIniciar: (o) => ipcRenderer.invoke('hw:bascula-iniciar', o),
    basculaDetener: () => ipcRenderer.invoke('hw:bascula-detener'),
    onBascula: (cb) => {
      const h = (_e, d) => cb(d);
      ipcRenderer.on('hw:bascula', h);
      return () => ipcRenderer.removeListener('hw:bascula', h);
    },
  },
});
