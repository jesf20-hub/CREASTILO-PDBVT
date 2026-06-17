import { useQuery } from '@tanstack/react-query';
import { productsApi } from '@/services/api';
import { Printer } from 'lucide-react';

interface Props {
  productId: number;
}

function buildLabelHtml(label: any): string {
  const parts: string[] = [];
  for (let i = 0; i < label.copias; i++) {
    parts.push('<div class="label">');
    parts.push('<div class="company">ERP ABARROTES</div>');
    parts.push('<div class="product">' + label.descripcion + '</div>');
    if (label.marca) parts.push('<div class="marca">' + label.marca + '</div>');
    parts.push('<div class="barcode-container"><svg class="barcode-svg"></svg></div>');
    parts.push('<div class="barcode-text">' + label.barcode + '</div>');
    parts.push('<div class="price">$' + Number(label.precio).toFixed(2) + '</div>');
    parts.push('</div>');
  }
  return parts.join('');
}

export default function BarcodeLabel({ productId }: Props) {
  const { data: label, isLoading } = useQuery({
    queryKey: ['product', 'barcode', productId],
    queryFn: () => productsApi.barcodeLabel(productId).then((r) => r.data),
    enabled: !!productId,
  });

  const openPrintWindow = () => {
    if (!label) return;
    const printHtml = [
      '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><style>',
      '@page{size:58mm 30mm;margin:2mm}',
      '*{margin:0;padding:0;box-sizing:border-box}',
      'body{font-family:Arial,sans-serif;font-size:10px;width:54mm}',
      '.label{text-align:center;border:1px dashed #ccc;padding:2mm;margin-bottom:1mm}',
      '.company{font-size:8px;font-weight:bold;color:#333}',
      '.product{font-size:9px;font-weight:bold;margin:1mm 0}',
      '.barcode-container{margin:1mm 0}',
      '.barcode-text{font-size:8px;color:#666}',
      '.price{font-size:11px;font-weight:bold;color:#000;margin-top:1mm}',
      '.marca{font-size:7px;color:#888}',
      '</style></head><body onload="window.print();window.close()">',
      buildLabelHtml(label),
      '<script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"></script>',
      '<script>document.addEventListener("DOMContentLoaded",function(){',
      'document.querySelectorAll(".barcode-svg").forEach(function(s){',
      'JsBarcode(s,"' + label.barcode + '",{format:"CODE128",width:1.5,height:30,displayValue:false,margin:0})',
      '})})</script>',
      '</body></html>',
    ].join('');
    const win = window.open('', '_blank', 'width=400,height=400');
    if (win) {
      win.document.write(printHtml);
      win.document.close();
    }
  };

  if (isLoading) return (
    <button disabled className="btn-secondary text-xs flex items-center gap-1 opacity-50">
      <Printer className="w-3 h-3" /> ...
    </button>
  );

  return (
    <button onClick={openPrintWindow} className="btn-secondary text-xs flex items-center gap-1">
      <Printer className="w-3 h-3" /> Etiqueta
    </button>
  );
}
