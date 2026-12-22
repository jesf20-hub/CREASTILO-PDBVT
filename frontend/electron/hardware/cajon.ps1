# Abre el cajon de dinero: manda el pulso ESC/POS (ESC p 0 25 250) en crudo a la
# impresora de tickets, que tiene el cajon conectado en su puerto RJ11 (DK).
# La impresora llega en $env:ERP_IMPRESORA; vacia = la predeterminada de Windows.
$ErrorActionPreference = 'Stop'
$src = @'
using System;
using System.Runtime.InteropServices;
public class ErpRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO { public string pDocName; public string pOutputFile; public string pDataType; }
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool OpenPrinter(string n, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool StartDocPrinter(IntPtr h, int level, [In] DOCINFO di);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool WritePrinter(IntPtr h, byte[] b, int n, out int w);
  public static void Send(string printer, byte[] bytes) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) throw new Exception("No se pudo abrir la impresora " + printer);
    try {
      DOCINFO di = new DOCINFO(); di.pDocName = "Abrir cajon"; di.pDataType = "RAW";
      if (!StartDocPrinter(h, 1, di)) throw new Exception("La impresora no acepto el trabajo");
      StartPagePrinter(h);
      int w; WritePrinter(h, bytes, bytes.Length, out w);
      EndPagePrinter(h); EndDocPrinter(h);
      if (w != bytes.Length) throw new Exception("La impresora no recibio el pulso del cajon");
    } finally { ClosePrinter(h); }
  }
}
'@
Add-Type -TypeDefinition $src
$impresora = $env:ERP_IMPRESORA
if ([string]::IsNullOrWhiteSpace($impresora)) {
  $impresora = (Get-CimInstance Win32_Printer | Where-Object { $_.Default } | Select-Object -First 1).Name
}
if ([string]::IsNullOrWhiteSpace($impresora)) { throw 'No hay impresora predeterminada' }
[ErpRawPrinter]::Send($impresora, [byte[]](0x1B, 0x70, 0x00, 0x19, 0xFA))
Write-Output "OK $impresora"
