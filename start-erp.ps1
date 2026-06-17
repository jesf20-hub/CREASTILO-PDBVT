param(
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSCommandPath

Write-Host "=== ERP Abarrotes - Inicio Rápido ===" -ForegroundColor Cyan
Write-Host ""

# Check PostgreSQL
try {
    $pgTest = & psql -U erp_user -d erp_abarrotes -c "SELECT 1" 2>&1
    if ($LASTEXITCODE -ne 0) { throw "No conecta" }
    Write-Host "  PostgreSQL: OK" -ForegroundColor Green
} catch {
    Write-Host "  PostgreSQL: No disponible - asegúrate de que PostgreSQL esté corriendo" -ForegroundColor Yellow
    Write-Host "  Usuario: erp_user | DB: erp_abarrotes | Puerto: 5432" -ForegroundColor Yellow
}

# Check .env
if (-not (Test-Path "$ProjectRoot\backend\.env")) {
    Write-Host "  Creando .env..." -ForegroundColor Yellow
    $secret = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 32 | ForEach-Object { [char]$_ })
    @"
DATABASE_URL=postgresql://erp_user:erp_password@localhost:5432/erp_abarrotes
JWT_SECRET=$secret
JWT_EXPIRES_IN=8h
PORT=3000
CORS_ORIGINS=http://localhost:5173
"@ | Set-Content -Path "$ProjectRoot\backend\.env" -Encoding ASCII
    Write-Host "  .env creado" -ForegroundColor Green
}

# Start Backend
Write-Host "  Iniciando backend en :3000..." -ForegroundColor Yellow
$backendJob = Start-Job -ScriptBlock {
    param($dir)
    Set-Location $dir
    npm run start:dev
} -ArgumentList "$ProjectRoot\backend"

# Wait for backend
Write-Host "  Esperando backend..." -NoNewline
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
    try {
        $req = Invoke-WebRequest -Uri "http://localhost:3000/api/v1/health" -UseBasicParsing -TimeoutSec 2
        if ($req.StatusCode -eq 200) { $ready = $true; break }
    } catch {}
    Start-Sleep -Seconds 1
    Write-Host "." -NoNewline
}
if ($ready) {
    Write-Host " OK" -ForegroundColor Green
} else {
    Write-Host " TIMEOUT" -ForegroundColor Red
}

# Start Frontend
Write-Host "  Iniciando frontend en :5173..." -ForegroundColor Yellow
$frontendJob = Start-Job -ScriptBlock {
    param($dir)
    Set-Location $dir
    npm run dev
} -ArgumentList "$ProjectRoot\frontend"

Start-Sleep -Seconds 3

Write-Host ""
Write-Host "=== ERP Abarrotes iniciado ===" -ForegroundColor Cyan
Write-Host "  Frontend: http://localhost:5173" -ForegroundColor Green
Write-Host "  Backend:  http://localhost:3000/api/v1" -ForegroundColor Green
Write-Host "  Swagger:  http://localhost:3000/api/docs" -ForegroundColor Green
Write-Host ""
Write-Host "Presiona Ctrl+C para detener todo" -ForegroundColor Yellow

if (-not $NoBrowser) {
    Start-Process "http://localhost:5173"
}

# Wait for both jobs
try {
    Wait-Job $backendJob, $frontendJob
} finally {
    Stop-Job $backendJob, $frontendJob -ErrorAction SilentlyContinue
    Remove-Job $backendJob, $frontendJob -ErrorAction SilentlyContinue
}
