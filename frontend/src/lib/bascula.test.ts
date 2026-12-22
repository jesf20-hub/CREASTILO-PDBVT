import { describe, expect, it, vi } from 'vitest';
import { parsePeso, simularBascula } from './bascula';

describe('parsePeso', () => {
  it('lee el formato de Torrey', () => {
    expect(parsePeso('   2.505 kg')).toEqual({ kilos: 2.505, estable: true });
    expect(parsePeso('0.750')).toEqual({ kilos: 0.75, estable: true });
  });

  it('lee ST/US y marca el inestable', () => {
    expect(parsePeso('ST,GS,+002.505,kg')).toEqual({ kilos: 2.505, estable: true });
    expect(parsePeso('US,GS,+000.120kg')).toEqual({ kilos: 0.12, estable: false });
    expect(parsePeso('?  1.200 kg')?.estable).toBe(false);
  });

  it('pasa gramos y libras a kilos y respeta el signo', () => {
    expect(parsePeso('2505 g')?.kilos).toBe(2.505);
    expect(parsePeso('5.00 lb')?.kilos).toBe(2.268);
    expect(parsePeso('-0.010 kg')?.kilos).toBe(-0.01);
    expect(parsePeso('1,250 kg')?.kilos).toBe(1.25);
  });

  it('ignora lo que no trae peso', () => {
    expect(parsePeso('')).toBeNull();
    expect(parsePeso('#CONECTADO')).toBeNull();
    expect(parsePeso('ERR')).toBeNull();
  });
});

describe('simularBascula', () => {
  it('sube inestable y termina estable en el peso pedido', () => {
    vi.useFakeTimers();
    const lecturas: any[] = [];
    const parar = simularBascula(1.5, (l) => lecturas.push(l), 100);
    vi.advanceTimersByTime(600);
    parar();
    vi.useRealTimers();
    expect(lecturas.slice(0, 4).every((l) => !l.estable)).toBe(true);
    expect(lecturas[lecturas.length - 1]).toEqual({ kilos: 1.5, estable: true });
  });
});
