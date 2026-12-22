import { useEffect, useRef, useCallback } from 'react';

interface BarcodeOptions {
  onScan: (barcode: string) => void;
  minLength?: number;
  timeThreshold?: number;
}

export function useBarcodeScanner({ onScan, minLength = 4, timeThreshold = 100 }: BarcodeOptions) {
  const buffer = useRef('');
  const lastTime = useRef(0);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    // Si se escribe en un campo, el campo recibe el texto y su Enter envía el formulario.
    // Antes el escáner cancelaba todo Enter de la página: ningún formulario se enviaba con Enter.
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
      buffer.current = '';
      return;
    }
    const now = Date.now();
    if (now - lastTime.current > timeThreshold * 2) {
      buffer.current = '';
    }
    lastTime.current = now;

    if (e.key === 'Enter') {
      const code = buffer.current.trim();
      if (code.length >= minLength) {
        onScan(code);
      }
      buffer.current = '';
      e.preventDefault();
      return;
    }

    if (e.key.length === 1) {
      buffer.current += e.key;
    }
  }, [onScan, minLength, timeThreshold]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);
}
