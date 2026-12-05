import { describe, it, expect } from 'vitest';
import { anneeASaisir, matiereComplete, niveauxASaisir, situationAnnee, statsClasseNiveau } from './examensSaisie';
import { anneeVide, type AnneeCursus } from './examens';

const annee = (o: Partial<AnneeCursus> & { note?: number }): AnneeCursus => {
  const a = anneeVide({ anneeScolaire: '2024-2025', niveau: '2nde', nbPeriodes: 2, matieres: [{ matiere: 'Maths', coefficient: 4 }] });
  if (o.note !== undefined) a.matieres[0].notes[0].note = o.note;
  return { ...a, ...o };
};

describe('saisie des années passées', () => {
  it('l\'année de l\'examen ne se saisit jamais ici : Bac → 2nde, 1ère ; BFEM → 6ème, 5ème, 4ème', () => {
    expect(niveauxASaisir('bac')).toEqual(['2nde', '1ère']);
    expect(niveauxASaisir('bfem')).toEqual(['6ème', '5ème', '4ème']);
  });

  it('un élève qui a vécu l\'année dans SenClass n\'a rien à saisir', () => {
    expect(situationAnnee({ niveau: '2nde', etat: 'notes', annee: annee({ source: 'senclass', note: 12 }) })).toBe('senclass');
    expect(situationAnnee({ niveau: '2nde', etat: 'notes', annee: annee({ source: 'senclass_calcule', note: 12 }) })).toBe('senclass');
  });

  it('année saisie, document seul, ou rien', () => {
    expect(situationAnnee({ niveau: '2nde', etat: 'notes', annee: annee({ source: 'saisie', note: 12 }) })).toBe('saisie');
    expect(situationAnnee({ niveau: '2nde', etat: 'document', annee: annee({ source: 'depot', document: 'x.pdf' }) })).toBe('document');
    expect(situationAnnee({ niveau: '2nde', etat: 'manquante' })).toBe('a_saisir');
    expect(situationAnnee(undefined)).toBe('a_saisir');
  });

  it('les compteurs d\'une carte de classe', () => {
    expect(statsClasseNiveau(['senclass', 'senclass', 'saisie', 'document', 'a_saisir'])).toEqual({
      total: 5, senclass: 2, saisis: 1, documents: 1, restants: 1, pourcentage: 80,
    });
  });

  it('une année neuve prend les matières du programme et l\'année scolaire comptée depuis l\'examen', () => {
    const a = anneeASaisir({ type: 'bac', anneeExamen: '2026-2027', niveau: '2nde', nbPeriodes: 2, matieres: [{ matiere: 'Maths', coefficient: 5 }] });
    expect(a.anneeScolaire).toBe('2024-2025');
    expect(a.source).toBe('saisie');
    expect(a.matieres.map(m => m.matiere)).toEqual(['Maths']);
  });

  it('une année commencée garde ses notes et reçoit les matières du programme qui lui manquent', () => {
    const a = anneeASaisir({
      type: 'bac', anneeExamen: '2026-2027', niveau: '2nde', nbPeriodes: 3,
      existante: annee({ source: 'saisie', note: 14 }),
      matieres: [{ matiere: 'Maths', coefficient: 5 }, { matiere: 'SVT', coefficient: 2 }],
    });
    expect(a.nbPeriodes).toBe(3);
    expect(a.matieres[0].notes[0].note).toBe(14);
    expect(a.matieres.map(m => m.matiere)).toEqual(['Maths', 'SVT']);
  });

  it('une matière est saisie quand chaque élève a au moins une note', () => {
    expect(matiereComplete([annee({ note: 12 }), annee({ note: 9 })], 'Maths')).toBe(true);
    expect(matiereComplete([annee({ note: 12 }), annee({})], 'Maths')).toBe(false);
    expect(matiereComplete([], 'Maths')).toBe(false);
  });
});
