# Genera icono .ico para la app Electron
# Requiere: npm install -g sharp (o usa https://icoconvert.com)

$svgContent = @'
<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <rect width="256" height="256" rx="32" fill="#0f766e"/>
  <text x="128" y="160" font-family="Arial,sans-serif" font-size="120" font-weight="bold" fill="white" text-anchor="middle">E</text>
  <text x="128" y="220" font-family="Arial,sans-serif" font-size="36" fill="rgba(255,255,255,0.8)" text-anchor="middle">ERP</text>
</svg>
'@

$svgPath = "$PSScriptRoot\icon.svg"
$icoPath = "$PSScriptRoot\icon.ico"
$pngPath = "$PSScriptRoot\icon.png"

Set-Content -Path $svgPath -Value $svgContent -Encoding UTF8

Write-Host "SVG icon creado en: $svgPath"
Write-Host ""
Write-Host "Para generar .ico:"
Write-Host "  1. Abre $svgPath en el navegador"
Write-Host "  2. Captura pantalla 256x256 como PNG"
Write-Host "  3. Usa https://icoconvert.com/ para convertir PNG a .ico"
Write-Host "  4. Guarda el resultado como $icoPath"
Write-Host ""
Write-Host "O usa sharp: npm install -g sharp && sharp -i $svgPath -o $icoPath --resize 256"
