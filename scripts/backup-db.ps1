param(
    [string]$DbName = "erp_abarrotes",
    [string]$DbUser = "erp_user",
    [string]$DbPassword = "erp_password",
    [string]$BackupDir = "../backend/backups"
)

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$filename = "backup_$timestamp.sql"
$fullPath = Join-Path $BackupDir $filename

if (-not (Test-Path $BackupDir)) {
    New-Item -ItemType Directory -Path $BackupDir -Force
}

$env:PGPASSWORD = $DbPassword
& "pg_dump" -U $DbUser -d $DbName -F c -f $fullPath 2>&1

if ($LASTEXITCODE -eq 0) {
    Write-Host "Backup creado: $fullPath"
    # Cleanup backups older than 30 days
    Get-ChildItem $BackupDir -Filter "*.sql" | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } | Remove-Item -Force
} else {
    Write-Host "Error al crear backup"
    exit 1
}
