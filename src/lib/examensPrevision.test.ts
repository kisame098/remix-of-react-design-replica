import { describe, expect, it } from 'vitest';
import {
  REGLAGES_PREVISION_DEFAUT as R, assezDeNotes, disciplinesDeLaClasse, estimerParametres, lireReglagesPrevision,
  decalagePourTaux, niveauMatiere, niveauRisque, preverEleve, tauxAttendu, tauxPourDecalage, type EleveObserve, type MatiereObservee,
} from './examensPrevision';
import { observerEleve, periodesComptees } from './examensPrevisionDonnees';
import type { GradePeriod, Subject } from '@/contexts/SchoolContext';

// Une matière : `n` devoirs + une composition par semestre autour de `niveau`.
const matiere = (cle: string, coefficient: number, niveau: number, semestres = 2, decalages = [-1, 1, 0.5, -0.5]): MatiereObservee => ({
  cle, nom: cle, coefficient, anterieures: [],
  observations: Array.from({ length: semestres }, (_, s) => [
    ...decalages.slice(0, 3).map((d, j) => ({ valeur: niveau + d, type: 'devoir' as const, t: s + 0.1 * (j + 1) })),
    { valeur: niveau + decalages[3], type: 'composition' as const, t: s + 0.8 },
  ]).flat(),
});
const eleve = (id: string, niveaux: Record<string, number>, coefs: Record<string, number> = { Maths: 5, Philo: 2, Anglais: 2 }): EleveObserve => ({
  id, classId: 'tle', matieres: Object.entries(niveaux).map(([c, n]) => matiere(c, coefs[c] ?? 1, n)),
});
// Une classe de 20 élèves, niveaux de 6 à 15.
const classe = Array.from({ length: 20 }, (_, i) => eleve(`e${i}`, { Maths: 6 + (i % 10), Philo: 7 + ((i * 3) % 9), Anglais: 8 + ((i * 7) % 8) }));
const params = estimerParametres(classe);
const prevoir = (e: EleveObserve) => preverEleve(e, params, R, { mentions: true, anneesFournies: 0 });

describe('prévision — couche 1 : le niveau dans chaque matière', () => {
  it('le bruit des notes et la dispersion de la classe sont mesurés sur l\'école', () => {
    expect(params.bruit.devoir).toBeGreaterThan(0);
    // Devoirs à +0,67 au-dessus de la composition : ramenés à l'échelle de la composition.
    expect(params.echelle.reference).toBe('composition');
    expect(params.echelle.devoir).toBeCloseTo(-2 / 3, 5);
    expect(params.aPriori.get('tle|Maths')!.moyenne).toBeCloseTo(10, 0);
  });

  it('contraction : une seule mauvaise note reste proche de la classe ; dix notes décident', () => {
    const une = { cle: 'Maths', nom: 'Maths', coefficient: 5, anterieures: [], observations: [{ valeur: 2, type: 'devoir' as const, t: 0.1 }] };
    const dix = { ...une, observations: Array.from({ length: 10 }, (_, j) => ({ valeur: 2, type: 'devoir' as const, t: j / 10 })) };
    const a = niveauMatiere('tle', une, params, R), b = niveauMatiere('tle', dix, params, R);
    expect(a.moyenne).toBeGreaterThan(b.moyenne);
    expect(a.variance).toBeGreaterThan(b.variance);
    expect(b.moyenne).toBeLessThan(4);
  });

  it('les années passées pèsent pour la part réglée, et seulement si elles sont fournies', () => {
    const m = matiere('Maths', 5, 12);
    const sans = niveauMatiere('tle', m, params, R).moyenne;
    const avec = niveauMatiere('tle', { ...m, anterieures: [4, 4] }, params, R).moyenne;
    expect(avec).toBeLessThan(sans);
    expect(avec).toBeGreaterThan(sans - (sans - 4) * 0.3);
  });
});

describe('prévision — simulation', () => {
  it('le même calcul redonne exactement le même résultat', () => {
    expect(prevoir(classe[3]).pAdmis).toBe(prevoir(classe[3]).pAdmis);
  });

  it('un très bon élève est presque sûr, un élève très faible presque perdu', () => {
    const fort = prevoir(eleve('fort', { Maths: 16, Philo: 15, Anglais: 16 }));
    const faible = prevoir(eleve('faible', { Maths: 5, Philo: 6, Anglais: 6 }));
    expect(fort.pAdmis).toBeGreaterThan(0.95);
    expect(fort.mention).toMatch(/Bien|Très Bien/);
    expect(faible.pAdmis).toBeLessThan(0.05);
    expect(faible.niveau).toBe('danger');
    expect(fort.intervalle[0]).toBeLessThan(fort.moyenneAttendue);
    expect(fort.intervalle[1]).toBeGreaterThan(fort.moyenneAttendue);
  });

  it('matières à renforcer : un gros coefficient passe avant une matière faible à petit coefficient', () => {
    const x = prevoir(eleve('limite', { Maths: 9.5, Philo: 7, Anglais: 10 }, { Maths: 5, Philo: 1, Anglais: 2 }));
    expect(x.renforts[0].cle).toBe('Maths');
    expect(x.renforts[0].pApres).toBeGreaterThan(x.renforts[0].pAvant);
  });

  it('pas assez de notes : pas de pourcentage', () => {
    const peu = { id: 'p', classId: 'tle', matieres: [matiere('Maths', 5, 12, 0), matiere('Philo', 2, 12, 0), matiere('Anglais', 2, 12)] };
    expect(assezDeNotes(peu.matieres)).toBe(false);
    expect(prevoir(peu).niveau).toBeNull();
  });

  it('l\'évolution compare avec l\'estimation sans la dernière période', () => {
    const e = eleve('evol', { Maths: 10 });
    e.matieres[0].observations = e.matieres[0].observations.map(o => ({ ...o, valeur: o.t >= 1 ? 5 : 14 }));
    const x = prevoir(e);
    expect(x.pPrecedente).not.toBeNull();
    expect(x.pPrecedente!).toBeGreaterThan(x.pAdmis);
  });
});

describe('prévision — classe et réglages', () => {
  it('taux attendu = somme des probabilités, avec une fourchette', () => {
    const p = classe.map(prevoir);
    const t = tauxAttendu(p);
    expect(t.admisAttendus).toBeCloseTo(p.reduce((s, x) => s + x.pAdmis, 0), 6);
    expect(t.fourchette[0]).toBeLessThanOrEqual(t.admisAttendus);
    expect(t.fourchette[1]).toBeGreaterThanOrEqual(t.admisAttendus);
  });

  it('une discipline est signalée quand trop d\'élèves sont sous 10', () => {
    const faibles = Array.from({ length: 6 }, (_, i) => eleve(`f${i}`, { Maths: 6 + i * 0.3, Philo: 12, Anglais: 12 }));
    const d = disciplinesDeLaClasse(faibles.map(prevoir), R);
    expect(d.find(x => x.cle === 'Maths')!.signalee).toBe(true);
    expect(d.find(x => x.cle === 'Philo')!.signalee).toBe(false);
  });

  it('niveaux de risque et réglages relus sans valeur absurde', () => {
    expect(niveauRisque(0.3, R)).toBe('danger');
    expect(niveauRisque(0.5, R)).toBe('surveiller');
    expect(niveauRisque(0.8, R)).toBe('bonne');
    expect(lireReglagesPrevision({ seuilAdmission: 50, seuilSecondTour: 12 })).toMatchObject({ seuilAdmission: 10, seuilSecondTour: null });
    expect(lireReglagesPrevision({ seuilSecondTour: 9 }).seuilSecondTour).toBe(9);
  });
});

describe('prévision — lecture des notes de SenClass', () => {
  const periode = (id: string, type: 'semester' | 'exam', startDate: string): GradePeriod =>
    ({ id, name: id, type, academicYearLabel: '2026-2027', ordering: 0, startDate, createdAt: new Date() });
  const periodes = [periode('s1', 'semester', '2026-10-01'), periode('blanc', 'exam', '2027-03-01'), periode('autre', 'exam', '2027-04-01'), periode('s2', 'semester', '2027-02-01')];
  const sujet = (id: string, periodId: string, name: string, subjectType: Subject['subjectType'] = 'obligatoire'): Subject =>
    ({ id, name, coefficient: 4, classId: 'tle', periodId, ordering: 0, subjectType });

  it('devoirs actifs, composition, examen blanc coché ; matière désactivée et facultative écartées', () => {
    const comptees = periodesComptees(periodes, '2026-2027', ['blanc']);
    expect(comptees.map(p => p.id)).toEqual(['s1', 's2', 'blanc']);
    const { eleve: e } = observerEleve({
      enrollmentId: 'ins', classId: 'tle', type: 'bac', periodes: comptees, lignes: [],
      donnees: {
        subjects: [sujet('m1', 's1', 'Maths'), sujet('m2', 's2', 'Maths'), sujet('mb', 'blanc', 'Mathématiques'), sujet('es', 's1', 'Espagnol'), sujet('mu', 's1', 'Musique', 'facultative')],
        grades: [
          { id: 'g1', studentEnrollmentId: 'ins', subjectId: 'm1', devoir1: 12, devoir4: 3, composition: 11 },
          { id: 'g2', studentEnrollmentId: 'ins', subjectId: 'mb', note: 13 },
          { id: 'g3', studentEnrollmentId: 'ins', subjectId: 'es', devoir1: 15 },
          { id: 'g4', studentEnrollmentId: 'ins', subjectId: 'mu', devoir1: 18 },
        ],
        gradePeriods: periodes,
        getSubjectSettings: id => (id === 'es' ? { id: '', subjectId: 'es', devoir1Active: true, devoir2Active: true, devoir3Active: true, devoir4Active: false, devoir5Active: false, studentSettings: { ins: { active: false } } } : undefined),
      },
    });
    expect(e.matieres.map(m => m.nom)).toEqual(['Maths']);
    expect(e.matieres[0].observations.map(o => [o.type, o.valeur])).toEqual([['devoir', 12], ['composition', 11], ['blanc', 13]]);
  });
});

describe('prévision — échelle de l\'examen et régularité', () => {
  // Les élèves e0…e19 : devoirs gonflés de 2 points, examens blancs 1 point sous la composition.
  const avecBlanc = (id: string, niveau: number, ecarts: number[]): EleveObserve => ({
    id, classId: 'tle',
    matieres: ['Maths', 'Philo', 'Anglais'].map(cle => ({
      cle, nom: cle, coefficient: 2, anterieures: [],
      observations: [
        ...ecarts.map((d, j) => ({ valeur: niveau + 2 + d, type: 'devoir' as const, t: 0.1 * (j + 1) })),
        { valeur: niveau, type: 'composition' as const, t: 0.8 },
        ...ecarts.map((d, j) => ({ valeur: niveau + 2 + d, type: 'devoir' as const, t: 1 + 0.1 * (j + 1) })),
        { valeur: niveau, type: 'composition' as const, t: 1.8 },
        { valeur: niveau - 1, type: 'blanc' as const, t: 2.5 },
      ],
    })),
  });
  const ecole = Array.from({ length: 24 }, (_, i) => avecBlanc(`r${i}`, 8 + (i % 8), i % 3 === 0 ? [-4, 4, 0] : [-1, 1, 0]));
  const p = estimerParametres(ecole);

  it('les devoirs, où l\'on se rattrape, sont ramenés au niveau des examens blancs', () => {
    expect(p.echelle.reference).toBe('blanc');
    expect(p.echelle.devoir).toBeCloseTo(-3, 5);
    expect(p.echelle.composition).toBeCloseTo(-1, 5);
  });

  it('un élève irrégulier a une dispersion propre plus grande qu\'un élève régulier', () => {
    expect(p.regularite.get('r0')!).toBeGreaterThan(1);
    expect(p.regularite.get('r1')!).toBeLessThan(1);
  });

  it('même niveau : au-dessus du seuil, l\'irrégulier a moins de chances ; en dessous, plus', () => {
    const regle = { ...R, poidsAnterieur: 0 };
    // Jumeaux de r0 (irrégulier) et r1 (régulier), au même niveau.
    const irr = avecBlanc('r0', 13, [-4, 4, 0]), reg = avecBlanc('r1', 13, [-1, 1, 0]);
    const pi = preverEleve(irr, p, regle, { mentions: false, anneesFournies: 0 });
    const pr = preverEleve(reg, p, regle, { mentions: false, anneesFournies: 0 });
    expect(pi.regularite).toBeGreaterThan(pr.regularite);
    expect(pi.pAdmis).toBeLessThan(pr.pAdmis);
    const irrBas = avecBlanc('r0', 9, [-4, 4, 0]), regBas = avecBlanc('r1', 9, [-1, 1, 0]);
    expect(preverEleve(irrBas, p, regle, { mentions: false, anneesFournies: 0 }).pAdmis)
      .toBeGreaterThan(preverEleve(regBas, p, regle, { mentions: false, anneesFournies: 0 }).pAdmis);
  });

  it('le décalage trouvé donne bien le taux visé', () => {
    const d = [{ moyenne: 11, ecart: 1.5 }, { moyenne: 9, ecart: 2 }, { moyenne: 13, ecart: 1 }];
    const x = decalagePourTaux(d, 10, 0.4);
    expect(tauxPourDecalage(d, 10, x)).toBeCloseTo(0.4, 3);
    expect(x).toBeLessThan(0);
  });
});