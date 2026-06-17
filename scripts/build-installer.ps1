param(
    [string]$Version = "1.0.0",
    [switch]$SkipBackend,
    [switch]$SkipFrontend
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot

Write-Host "=== ERP Abarrotes - Build Installer ===" -ForegroundColor Cyan
Write-Host "Version: $Version" -ForegroundColor Cyan
Write-Host ""

# 1. Build Backend
if (-not $SkipBackend) {
    Write-Host "[1/4] Compilando backend..." -ForegroundColor Yellow
    Push-Location "$ProjectRoot\backend"
    try {
        npm run build
        if ($LASTEXITCODE -ne 0) { throw "Error compilando backend" }
    } finally {
        Pop-Location
    }
    Write-Host "  Backend compilado correctamente" -ForegroundColor Green
} else {
    Write-Host "[1/4] SKIP: Backend" -ForegroundColor Gray
}

# 2. Build Frontend
if (-not $SkipFrontend) {
    Write-Host "[2/4] Compilando frontend..." -ForegroundColor Yellow
    Push-Location "$ProjectRoot\frontend"
    try {
        npm run build
        if ($LASTEXITCODE -ne 0) { throw "Error compilando frontend" }
    } finally {
        Pop-Location
    }
    Write-Host "  Frontend compilado correctamente" -ForegroundColor Green
} else {
    Write-Host "[2/4] SKIP: Frontend" -ForegroundColor Gray
}

# 3. Create backend .env
Write-Host "[3/4] Generando .env para producción..." -ForegroundColor Yellow
$secret = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 32 | ForEach-Object { [char]$_ })
$envPath = "$ProjectRoot\backend\.env"
@"
DATABASE_URL=postgresql://erp_user:erp_password@localhost:5432/erp_abarrotes
JWT_SECRET=$secret
JWT_EXPIRES_IN=8h
PORT=3000
CORS_ORIGINS=http://localhost:5173
"@ | Set-Content -Path $envPath -Encoding ASCII
Write-Host "  .env creado con JWT_SECRET generado" -ForegroundColor Green

# 4. Create installer directory
Write-Host "[4/4] Preparando archivos para instalador..." -ForegroundColor Yellow
$outputDir = "$ProjectRoot\installer\output"
if (-not (Test-Path $outputDir)) {
    New-Item -ItemType Directory -Path $outputDir -Force | Out-Null
}

# Copy backend build
$backendDist = "$ProjectRoot\installer\output\backend"
if (Test-Path $backendDist) { Remove-Item -Recurse -Force $backendDist }
New-Item -ItemType Directory -Path $backendDist -Force | Out-Null

Copy-Item "$ProjectRoot\backend\dist\src\*" "$backendDist\dist\src\" -Recurse -Force
Copy-Item "$ProjectRoot\backend\package.json" "$backendDist\" -Force
Copy-Item "$ProjectRoot\backend\prisma\*" "$backendDist\prisma\" -Recurse -Force
Copy-Item "$ProjectRoot\backend\.env" "$backendDist\" -Force

# Install production dependencies for backend
Push-Location $backendDist
try {
    & npm install --production
    if ($LASTEXITCODE -ne 0) { throw "Error instalando dependencias backend" }
} finally {
    Pop-Location
}

# Copy scripts
$scriptsDir = "$ProjectRoot\installer\output\scripts"
if (Test-Path $scriptsDir) { Remove-Item -Recurse -Force $scriptsDir }
New-Item -ItemType Directory -Path $scriptsDir -Force | Out-Null
Copy-Item "$ProjectRoot\scripts\backup-db.ps1" "$scriptsDir\" -Force

Write-Host ""
Write-Host "=== Build completo ===" -ForegroundColor Cyan
Write-Host ""
Write-Host "Para crear el instalador final:"
Write-Host "  1. Descarga Inno Setup (https://jrsoftware.org/isdl.php)"
Write-Host "  2. Abre installer/setup.iss con Inno Setup"
Write-Host "  3. Compila (Ctrl+F9)"
Write-Host ""
Write-Host "Opcional - Empaquetado ZIP portátil:" -ForegroundColor Yellow
Write-Host "  Compress-Archive -Path installer\output\* -DestinationPath erp-abarrotes-$Version.zip"
