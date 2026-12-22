# Puertos serie (COM) de esta PC, uno por linea.
[System.IO.Ports.SerialPort]::GetPortNames() | Sort-Object -Unique
