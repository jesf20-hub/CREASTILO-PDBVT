const { Service } = require('node-windows');

const svc = new Service({
  name: 'ERP Abarrotes Backend',
  description: 'API REST del sistema ERP para abarrotes al mayoreo',
  script: require('path').join(__dirname, 'dist', 'main.js'),
  env: [
    { name: 'PORT', value: '3000' },
    { name: 'NODE_ENV', value: 'production' },
  ],
  nodeOptions: ['--max-old-space-size=512'],
});

svc.on('install', () => {
  console.log('Servicio instalado correctamente.');
  svc.start();
});

svc.on('alreadyinstalled', () => {
  console.log('El servicio ya está instalado.');
});

svc.on('start', () => {
  console.log('Servicio iniciado.');
});

svc.on('stop', () => {
  console.log('Servicio detenido.');
});

svc.on('uninstall', () => {
  console.log('Servicio desinstalado.');
});

const args = process.argv.slice(2);
if (args.includes('--install')) {
  svc.install();
} else if (args.includes('--uninstall')) {
  svc.uninstall();
} else {
  console.log('Uso: node service.js --install | --uninstall');
}
