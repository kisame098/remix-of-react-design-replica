import { describe, expect, it } from 'vitest';
import { TAUX_NATIONAL, normaliserSerie, repereNational, tauxVise } from './examensReperesNationaux';

describe('repères nationaux', () => {
  it('les écritures d\'une série se rejoignent', () => {
    expect(normaliserSerie('s2')).toBe('S2');
    expect(normaliserSerie('Série S1')).toBe('S1');
    expect(normaliserSerie('L’1')).toBe("L'1");
    expect(normaliserSerie('L1')).toBe("L'1");
    expect(normaliserSerie('LAR')).toBe('L-AR');
    expect(normaliserSerie('Z9')).toBeNull();
  });

  it('chiffres officiels du MESRI', () => {
    expect(TAUX_NATIONAL.bac[2025]).toBe(0.4762);
    expect(TAUX_NATIONAL.bac[2024]).toBe(0.505);
  });

  it('une série réputée réussit mieux que la moyenne, une autre moins', () => {
    const national = repereNational('bac').taux;
    expect(repereNational('bac', 'S1').taux).toBeGreaterThan(0.9);
    expect(repereNational('bac', 'L2').taux).toBeLessThan(national);
    expect(repereNational('bac', 'S2').taux).toBeGreaterThan(national);
    expect(repereNational('bfem').libelle).toMatch(/national/);
  });

  it('le taux visé est entre les notes de l\'école et le repère', () => {
    const v = tauxVise(0.8, 0.5, 0.5);
    expect(v).toBeLessThan(0.8);
    expect(v).toBeGreaterThan(0.5);
    expect(tauxVise(0.8, 0.5, 0)).toBeCloseTo(0.8, 5);
  });
});
