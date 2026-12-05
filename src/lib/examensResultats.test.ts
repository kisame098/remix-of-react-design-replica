import { describe, expect, it } from 'vitest';
import { bilan, calibrer, fiabilite, lireListe, lireResultat, mentionDeduite, type ResultatCandidat } from './examensResultats';

const r = (statut: ResultatCandidat['statut'], pAdmis?: number, moyenne = 10, ecart = 1.5): ResultatCandidat =>
  ({ statut, prevision: pAdmis === undefined ? undefined : { pAdmis, moyenne, ecart } });

describe('résultats officiels', () => {
  it('lecture prudente de la colonne', () => {
    expect(lireResultat(null)).toBeUndefined();
    expect(lireResultat({ statut: 'reçu' })).toBeUndefined();
    expect(lireResultat({ statut: 'admis_1', moyenne: 25, prevision: { pAdmis: 2 } })).toEqual({ statut: 'admis_1', moyenne: undefined, mention: undefined, prevision: undefined, saisiLe: undefined, saisiPar: undefined });
  });

  it('taux = admis / présents ; les absents et les non saisis ne comptent pas', () => {
    const b = bilan([r('admis_1', 0.8), r('admis_2', 0.5), r('ajourne', 0.3), r('absent', 0.9), undefined]);
    expect(b).toMatchObject({ candidats: 5, saisis: 4, presents: 3, admis1: 1, admis2: 1, ajournes: 1, absents: 1 });
    expect(b.taux).toBeCloseTo(2 / 3);
    expect(b.prevus).toBeCloseTo(1.6);
  });

  it('mention du Bac d\'après la moyenne, seulement pour un admis', () => {
    expect(mentionDeduite({ statut: 'admis_1', moyenne: 12.4 }, true)).toBe('Assez Bien');
    expect(mentionDeduite({ statut: 'ajourne', moyenne: 12.4 }, true)).toBeUndefined();
    expect(mentionDeduite({ statut: 'admis_1', moyenne: 12.4 }, false)).toBeUndefined();
  });

  it('fiabilité : score de Brier de la prévision contre la règle « moyenne ≥ 10 »', () => {
    const f = fiabilite([r('admis_1', 0.9, 12), r('ajourne', 0.2, 9), r('admis_1', 0.6, 9.5), r('absent', 0.5)], 10)!;
    expect(f.n).toBe(3);
    expect(f.brier).toBeCloseTo((0.01 + 0.04 + 0.16) / 3);
    expect(f.brierNaif).toBeCloseTo(1 / 3);
    expect(f.tranches.map(t => t.n)).toEqual([1, 1, 1]);
  });

  it('ajustement : une école dont les élèves réussissent mieux qu\'annoncé reçoit un écart positif', () => {
    // Annoncés autour de 9,5 de moyenne attendue, mais les trois quarts sont admis.
    const liste = Array.from({ length: 40 }, (_, i) => r(i % 4 === 0 ? 'ajourne' : 'admis_1', 0.37, 9.5, 1.5));
    const c = calibrer(liste, 10)!;
    expect(c.n).toBe(40);
    expect(c.decalage).toBeGreaterThan(0.5);
  });

  it('pas d\'ajustement sur trop peu de résultats', () => {
    expect(calibrer(Array.from({ length: 10 }, () => r('admis_1', 0.5)), 10)).toBeNull();
  });

  it('liste collée : candidat reconnu par n° de table, matricule ou nom ; résultat, mention, moyenne', () => {
    const candidats = [
      { id: 'a', nom: 'DIOP Awa', numeroTable: '12345' },
      { id: 'b', nom: 'FALL Moussa', matricule: 'ETU-9' },
      { id: 'c', nom: 'SOW Fatou' },
    ];
    const l = lireListe('12345 DIOP Awa Admis Assez Bien 12,45\nETU-9 ajourné 8,90\nSow Fatou admis au second tour\nNDIAYE Ali admis\n12345 inconnu', candidats);
    expect(l[0]).toMatchObject({ candidatId: 'a', statut: 'admis_1', mention: 'Assez Bien', moyenne: 12.45 });
    expect(l[1]).toMatchObject({ candidatId: 'b', statut: 'ajourne', moyenne: 8.9 });
    expect(l[2]).toMatchObject({ candidatId: 'c', statut: 'admis_2' });
    expect(l[3].candidatId).toBeUndefined();
    expect(l[4].statut).toBeUndefined();
  });
});
