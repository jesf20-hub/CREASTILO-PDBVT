param(
    [switch]$NoBrowser,
    [switch]$ForceRebuild
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSCommandPath

Write-Host "=== ERP Abarrotes - PRODUCCION ===" -ForegroundColor Cyan

# Rebuild if requested
if ($ForceRebuild) {
    Write-Host "`n  [1/3] Reconstruyendo backend..." -ForegroundColor Yellow
    Push-Location "$ProjectRoot\backend"
    npm run build
    Pop-Location

    Write-Host "  [2/3] Reconstruyendo frontend..." -ForegroundColor Yellow
    Push-Location "$ProjectRoot\frontend"
    npm run build
    Pop-Location
} else {
    Write-Host "`n  [skip] Build omitido (usa -ForceRebuild para reconstruir)" -ForegroundColor DarkGray
}

# Verify builds exist
if (-not (Test-Path "$ProjectRoot\backend\dist\src\main.js")) {
    Write-Host "  ERROR: Falta build del backend. Ejecuta:" -ForegroundColor Red
    Write-Host "    cd backend && npm run build" -ForegroundColor Red
    exit 1
}
if (-not (Test-Path "$ProjectRoot\frontend\dist\index.html")) {
    Write-Host "  ERROR: Falta build del frontend. Ejecuta:" -ForegroundColor Red
    Write-Host "    cd frontend && npm run build" -ForegroundColor Red
    exit 1
}

# Kill existing processes on port 3000
$oldPid = (Get-NetTCPConnection -LocalPort 3000 -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess
if ($oldPid) {
    Write-Host "  Deteniendo proceso anterior (PID $oldPid)..." -ForegroundColor Yellow
    Stop-Process -Id $oldPid -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
}

# Start Backend
Write-Host "`n  [3/3] Iniciando ERP en :3000..." -ForegroundColor Green
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = "node"
$psi.Arguments = "dist/src/main.js"
$psi.WorkingDirectory = "$ProjectRoot\backend"
$psi.UseShellExecute = $false
$psi.CreateNoWindow = $true
$p = [System.Diagnostics.Process]::Start($psi)
Start-Sleep -Seconds 3

# Health check
$ready = $false
for ($i = 0; $i -lt 20; $i++) {
    try {
        $req = Invoke-WebRequest -Uri "http://localhost:3000/api/v1/health" -UseBasicParsing -TimeoutSec 2
        if ($req.StatusCode -eq 200) { $ready = $true; break }
    } catch {}
    Start-Sleep -Seconds 1
}

Write-Host ""
if ($ready) {
    Write-Host "  ERP Abarrotes iniciado exitosamente" -ForegroundColor Green
} else {
    Write-Host "  ERROR: No se pudo iniciar. Verifica PostgreSQL y las credenciales .env" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "  Sistema:  http://localhost:3000" -ForegroundColor Cyan
Write-Host "  API:      http://localhost:3000/api/v1" -ForegroundColor Cyan
Write-Host "  Swagger:  http://localhost:3000/api/docs" -ForegroundColor Cyan
Write-Host ""
Write-Host "  Login: admin / Admin123!" -ForegroundColor Yellow
Write-Host ""

if (-not $NoBrowser) {
    Start-Process "http://localhost:3000"
}

Write-Host "Presiona cualquier tecla para detener el servidor..." -ForegroundColor DarkGray
$null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
Write-Host "`nDeteniendo..."
try { $p.Kill() } catch {}
Write-Host "Servidor detenido."
