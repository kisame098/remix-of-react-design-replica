import { describe, expect, it } from 'vitest';
import { borner, messageDevis, OPTIONS_PACK, totalPack } from './packExamenBlanc';

const ecole = { niveaux: 1, eleves: 120, matieres: 8 };

describe('Pack Examen blanc à la carte', () => {
  it('ne compte que les options cochées', () => {
    expect(totalPack([], ecole)).toBe(0);
    expect(totalPack(['sujets'], ecole)).toBe(30_000);
    expect(totalPack(['sujets', 'corriges', 'rapport'], ecole)).toBe(50_000);
  });

  it('applique la bonne unité à chaque option', () => {
    expect(totalPack(['sujets'], { ...ecole, niveaux: 3 })).toBe(90_000);
    expect(totalPack(['impression'], ecole)).toBe(120_000);
    expect(totalPack(['correction'], ecole)).toBe(120 * 8 * 300);
    expect(totalPack(['surveillance'], { ...ecole, niveaux: 3 })).toBe(60_000);
  });

  it('le total est la somme des options', () => {
    expect(totalPack(OPTIONS_PACK.map(o => o.id), ecole)).toBe(518_000);
  });

  it('la saisie des notes est offerte', () => {
    expect(totalPack(['sujets', 'notes'], ecole)).toBe(30_000);
    expect(messageDevis(['sujets', 'notes'], ecole)).toContain('Saisie des notes : Gratuit');
  });

  it('refuse les saisies absurdes', () => {
    expect(borner(NaN, 1, 8)).toBe(1);
    expect(borner(-5, 1, 8)).toBe(1);
    expect(borner(99, 1, 8)).toBe(8);
    expect(borner(2.9, 1, 8)).toBe(2);
  });

  it('le message reprend le choix et le total, sans les options refusées', () => {
    const m = messageDevis(['sujets', 'impression'], ecole);
    expect(m).toContain('Sujets nouveaux : 30 000 FCFA');
    expect(m).toContain('Total estimé : 150 000 FCFA');
    expect(m).not.toContain('Correction des copies');
  });
});
