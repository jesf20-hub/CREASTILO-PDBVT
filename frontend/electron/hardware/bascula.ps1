# Lee la bascula por el puerto serie y escribe lo que mande, tal cual, en la salida.
# La app de escritorio parte las lineas y saca el peso (src/lib/bascula.ts).
# Puerto, baudios y comando llegan en variables de entorno ya validadas:
#   ERP_PUERTO=COM3  ERP_BAUDIOS=9600  ERP_COMANDO=P | W | ENQ | (vacio: la bascula transmite sola)
$ErrorActionPreference = 'Stop'
$p = New-Object System.IO.Ports.SerialPort $env:ERP_PUERTO, ([int]$env:ERP_BAUDIOS), 'None', 8, 'One'
$p.ReadTimeout = 500
$p.Open()
[Console]::Out.WriteLine('#CONECTADO')
$cmd = $env:ERP_COMANDO
if ($cmd -eq 'ENQ') { $cmd = [string][char]5 }
try {
  while ($true) {
    if ($cmd) { $p.Write($cmd) }
    Start-Sleep -Milliseconds 250
    $t = $p.ReadExisting()
    if ($t) { [Console]::Out.Write($t); [Console]::Out.Flush() }
  }
} finally { $p.Close() }
