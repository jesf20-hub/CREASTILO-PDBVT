// Script de un solo uso para generar electron/icon.ico real — antes era un
// placeholder de texto (180 bytes, "Placeholder: Replace this file...") que
// hacía fallar electron-builder ("shas unknown format"). Usa el mismo diseño
// SVG que ya proponía build-icon.ps1 (cuadro teal #0f766e con "E"/"ERP").
const sharp = require('sharp');
const toIco = require('to-ico');
const fs = require('fs');
const path = require('path');

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <rect width="256" height="256" rx="32" fill="#0f766e"/>
  <text x="128" y="160" font-family="Arial,sans-serif" font-size="120" font-weight="bold" fill="white" text-anchor="middle">E</text>
  <text x="128" y="220" font-family="Arial,sans-serif" font-size="36" fill="rgba(255,255,255,0.8)" text-anchor="middle">ERP</text>
</svg>`;

async function main() {
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const pngBuffers = await Promise.all(
    sizes.map((size) => sharp(Buffer.from(svg)).resize(size, size).png().toBuffer()),
  );
  const icoBuffer = await toIco(pngBuffers);
  fs.writeFileSync(path.join(__dirname, 'icon.ico'), icoBuffer);
  console.log(`icon.ico generado: ${icoBuffer.length} bytes, ${sizes.length} resoluciones (${sizes.join(', ')})`);
}

main().catch((err) => { console.error(err); process.exit(1); });
