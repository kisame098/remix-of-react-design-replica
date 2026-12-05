import { describe, it, expect } from 'vitest';
import type { StudentRanking } from '@/hooks/useClassRanking';
import {
  anneeDepuisClassements, anneeDepuisLigne, anneeScolairePrecedente, anneeVide, calculerRangs, cleMatiere,
  decisionProposee, dossierComplet, fusionnerAnnees, ligneDepuisAnnee, lignesDossier, lireNote, lireRang,
  moyennesDeduites, nomParDefautSession, redimensionnerPeriodes, versBrouillon, depuisBrouillon, type AnneeCursus,
} from './examens';

// ════════════════════════════════════════════════════════════════════════════
// Dossier scolaire d'un candidat au Bac / BFEM : chaque année du cycle, d'où
// viennent ses notes, et ce qui s'en déduit. Une année absente ne compte
// jamais zéro ; un rang officiel saisi n'est jamais écrasé.
// ════════════════════════════════════════════════════════════════════════════

const classe = (eleve: string, moyenne: number, rang: number, notes: Record<string, number | null>): StudentRanking => ({
  studentId: eleve, studentCode: eleve, firstName: eleve, lastName: eleve,
  averageGeneral: moyenne, totalCoef: 10, rank: rang,
  subjectDetails: Object.entries(notes).map(([subjectName, muMat]) => ({
    subjectName, muDev: null, composition: null, muMat, coef: subjectName === 'Français' ? 4 : 2, pPond: muMat === null ? null : muMat * 2,
  })),
});

describe('année vécue dans SenClass (bulletins de la classe)', () => {
  const s1 = [
    classe('awa', 14.69, 1, { 'Français': 14.63, 'Mathématiques': 15.75 }),
    classe('bob', 12, 2, { 'Français': 15, 'Mathématiques': 9 }),
    classe('cid', 9, 3, { 'Français': 8, 'Mathématiques': null }),
  ];
  const s2 = [
    classe('awa', 13.63, 1, { 'Français': 14.5, 'Mathématiques': 14.88 }),
    classe('bob', 11, 2, { 'Français': 12, 'Mathématiques': 10 }),
  ];
  const annee = anneeDepuisClassements({
    enrollmentId: 'awa', anneeScolaire: '2025-2026', niveau: '2nde', classe: '2nde L', source: 'senclass',
    periodes: [{ nom: 'Semestre 1', classement: s1 }, { nom: 'Semestre 2', classement: s2 }],
  })!;

  it('reprend notes, rangs par matière et moyennes de chaque période', () => {
    const francais = annee.matieres.find(m => m.matiere === 'Français')!;
    expect(francais.notes).toEqual([{ note: 14.63, rang: 2 }, { note: 14.5, rang: 1 }]);
    expect(annee.periodes).toEqual([{ moyenne: 14.69, rang: 1 }, { moyenne: 13.63, rang: 1 }]);
    expect(annee.libellesPeriodes).toEqual(['Semestre 1', 'Semestre 2']);
    expect(annee.effectif).toBe(3);
  });

  it('moyenne annuelle = moyenne des périodes, rang annuel parmi la classe', () => {
    expect(annee.moyenneAnnuelle).toBeCloseTo(14.16, 2);
    expect(annee.rangAnnuel).toBe(1);
  });

  it('une matière non notée reste vide, elle ne compte pas zéro dans le rang des autres', () => {
    const maths = anneeDepuisClassements({
      enrollmentId: 'bob', anneeScolaire: '2025-2026', niveau: '2nde', source: 'senclass',
      periodes: [{ nom: 'S1', classement: s1 }],
    })!.matieres.find(m => m.matiere === 'Mathématiques')!;
    expect(maths.notes[0]).toEqual({ note: 9, rang: 2 });
  });

  it('un élève absent de toutes les périodes n\'a pas d\'année', () => {
    expect(anneeDepuisClassements({ enrollmentId: 'zoe', anneeScolaire: '2025-2026', niveau: '2nde', source: 'senclass', periodes: [{ nom: 'S1', classement: s1 }] })).toBeNull();
  });

  it('un élève arrivé au 2e semestre n\'a qu\'une période, pas une période à zéro', () => {
    const arrive = anneeDepuisClassements({
      enrollmentId: 'dan', anneeScolaire: '2025-2026', niveau: '2nde', source: 'senclass',
      periodes: [{ nom: 'S1', classement: s1 }, { nom: 'S2', classement: [...s2, classe('dan', 10, 3, { 'Français': 10 })] }],
    })!;
    expect(arrive.nbPeriodes).toBe(1);
    expect(arrive.moyenneAnnuelle).toBe(10);
  });
});

describe('année saisie par l\'école', () => {
  const base = (): AnneeCursus => anneeVide({
    anneeScolaire: '2025-2026', niveau: '1ère', nbPeriodes: 2,
    matieres: [{ matiere: 'Français', coefficient: 4 }, { matiere: 'Mathématiques', coefficient: 2 }],
  });

  it('les moyennes se déduisent des notes et des coefficients', () => {
    const a = base();
    a.matieres[0].notes = [{ note: 12, rang: null }, { note: 14, rang: null }];
    a.matieres[1].notes = [{ note: 6, rang: null }, { note: null, rang: null }];
    const d = moyennesDeduites(a);
    expect(d.periodes[0]).toBe(10);      // (12×4 + 6×2) / 6
    expect(d.periodes[1]).toBe(14);      // Maths non notée : pas comptée zéro
    expect(d.annuelle).toBe(12);
  });

  it('une moyenne saisie à la main l\'emporte, même sans notes de matières', () => {
    const a = base();
    a.moyenneAnnuelle = 13.5;
    expect(moyennesDeduites(a).annuelle).toBe(13.5);
    const b = base();
    b.periodes[0].moyenne = 11;
    expect(moyennesDeduites(b)).toEqual({ periodes: [11, null], annuelle: 11 });
  });

  it('rangs calculés pour la classe saisie, sans écraser un rang officiel', () => {
    const awa = base(); awa.matieres[0].notes[0] = { note: 15, rang: null };
    const bob = base(); bob.matieres[0].notes[0] = { note: 12, rang: 7 }; // venu d'ailleurs : rang officiel
    const cid = base(); cid.matieres[0].notes[0] = { note: 15, rang: null };
    const [a, b, c] = calculerRangs([awa, bob, cid]);
    expect(a.matieres[0].notes[0].rang).toBe(1);
    expect(c.matieres[0].notes[0].rang).toBe(1);   // ex æquo
    expect(b.matieres[0].notes[0].rang).toBe(7);
    expect(a.periodes[0].rang).toBe(1);
    expect(b.rangAnnuel).toBe(3);
  });

  it('décision proposée selon le seuil du cycle', () => {
    expect(decisionProposee(10, 10)).toBe('Admis en classe supérieure');
    expect(decisionProposee(9.99, 10)).toBe('Redouble');
    expect(decisionProposee(null, 10)).toBeUndefined();
  });

  it('passer de 2 à 3 périodes garde les notes déjà saisies', () => {
    const a = base(); a.matieres[0].notes[1] = { note: 11, rang: 2 };
    const b = redimensionnerPeriodes(a, 3);
    expect(b.matieres[0].notes).toHaveLength(3);
    expect(b.matieres[0].notes[1]).toEqual({ note: 11, rang: 2 });
    expect(b.periodes).toHaveLength(3);
  });

  it('aller-retour base de données sans perte', () => {
    const a = base();
    a.matieres[0].notes[0] = { note: 12.345, rang: 3 };
    a.moyenneAnnuelle = 11.5; a.etablissement = 'Lycée Blaise Diagne'; a.effectif = 45;
    const lu = anneeDepuisLigne({ id: 'x', ...ligneDepuisAnnee(a, 'ecole', 'eleve') });
    expect(lu.matieres[0].notes[0]).toEqual({ note: 12.35, rang: 3 });
    expect(lu.moyenneAnnuelle).toBe(11.5);
    expect(lu.etablissement).toBe('Lycée Blaise Diagne');
    expect(lu.source).toBe('saisie');
  });

  it('une ligne sans note mais avec un document est un « document déposé »', () => {
    const a = base(); a.document = 'ecole/eleve/livret.pdf';
    expect(anneeDepuisLigne({ id: 'x', ...ligneDepuisAnnee(a, 'ecole', 'eleve') }).source).toBe('depot');
  });
});

describe('le dossier d\'un candidat', () => {
  const annee = (anneeScolaire: string, niveau: string, o: Partial<AnneeCursus> = {}): AnneeCursus => ({
    ...anneeVide({ anneeScolaire, niveau, nbPeriodes: 2 }), moyenneAnnuelle: 12, ...o,
  });

  it('une année saisie remplace l\'année SenClass de la même année scolaire', () => {
    const r = fusionnerAnnees(
      [annee('2025-2026', '1ère', { source: 'senclass', moyenneAnnuelle: 11 })],
      [annee('2025-2026', '1ère', { source: 'saisie', moyenneAnnuelle: 12.5 })],
    );
    expect(r).toHaveLength(1);
    expect(r[0].moyenneAnnuelle).toBe(12.5);
  });

  it('Bac : 2nde et 1ère seulement (le dossier se dépose avant le 1er semestre de Tle) ; il manque la 2nde', () => {
    const l = lignesDossier('bac', [annee('2025-2026', '1ère'), annee('2026-2027', 'Tle')]);
    expect(l.map(x => [x.niveau, x.etat])).toEqual([['2nde', 'manquante'], ['1ère', 'notes']]);
    expect(dossierComplet(l)).toBe(false);
  });

  it('la Tle sans notes ne rend pas un dossier incomplet', () => {
    expect(dossierComplet(lignesDossier('bac', [annee('2024-2025', '2nde'), annee('2025-2026', '1ère')]))).toBe(true);
  });

  it('un redoublant : c\'est la dernière année du niveau qui compte', () => {
    const l = lignesDossier('bac', [annee('2024-2025', '1ère', { moyenneAnnuelle: 8 }), annee('2025-2026', '1ère', { moyenneAnnuelle: 11 })]);
    expect(l[1].annee?.moyenneAnnuelle).toBe(11);
  });

  it('BFEM : 6ème, 5ème, 4ème ; un document seul suffit à compléter une année', () => {
    const l = lignesDossier('bfem', [
      annee('2023-2024', '6ème'), annee('2024-2025', '5ème'),
      annee('2025-2026', '4ème', { moyenneAnnuelle: null, document: 'livret.jpg' }), annee('2026-2027', '3ème'),
    ]);
    expect(l.map(x => x.niveau)).toEqual(['6ème', '5ème', '4ème']);
    expect(l[2].etat).toBe('document');
    expect(dossierComplet(l)).toBe(true);
  });
});

describe('noms de matières d\'une année à l\'autre', () => {
  it('rapproche les écritures courantes', () => {
    expect(cleMatiere('Maths')).toBe(cleMatiere('MATHÉMATIQUES'));
    expect(cleMatiere('LV1 Anglais')).toBe(cleMatiere('Anglais'));
    expect(cleMatiere('S.V.T')).toBe(cleMatiere('Sciences de la Vie et de la Terre'));
    expect(cleMatiere('HIST - GEO')).toBe(cleMatiere('Histoire-Géographie'));
    expect(cleMatiere('Sc-Physiques')).toBe(cleMatiere('PC'));
  });

  it('ne confond pas deux matières différentes', () => {
    expect(cleMatiere('Anglais')).not.toBe(cleMatiere('Arabe'));
  });

  it('la correspondance choisie par l\'école l\'emporte', () => {
    expect(cleMatiere('Économie générale', { 'economie generale': 'economie' })).toBe('economie');
  });
});

describe('saisie', () => {
  it('lit une note à la virgule ou au point, refuse hors de 0–20', () => {
    expect(lireNote('12,5')).toBe(12.5);
    expect(lireNote(' 9.75 ')).toBe(9.75);
    expect(lireNote('')).toBeNull();
    expect(lireNote('21')).toBe('invalide');
    expect(lireNote('abc')).toBe('invalide');
  });

  it('lit un rang « 3 », « 3e » ou « 1er »', () => {
    expect(lireRang('3')).toBe(3);
    expect(lireRang('3e')).toBe(3);
    expect(lireRang('1er')).toBe(1);
    expect(lireRang('0')).toBe('invalide');
    expect(lireRang('')).toBeNull();
  });

  it('noms et années', () => {
    expect(nomParDefautSession('bac', '2026-2027')).toBe('Bac 2027');
    expect(anneeScolairePrecedente('2026-2027')).toBe('2025-2026');
    expect(anneeScolairePrecedente('2026-2027', 2)).toBe('2024-2025');
  });
});

describe('document déposé sur une année vécue dans SenClass', () => {
  it('le document s\'ajoute, les notes de SenClass restent', () => {
    const senclass: AnneeCursus = { ...anneeVide({ anneeScolaire: '2025-2026', niveau: '1ère', nbPeriodes: 2 }), source: 'senclass', moyenneAnnuelle: 13 };
    const depot: AnneeCursus = { ...anneeVide({ anneeScolaire: '2025-2026', niveau: '1ère', nbPeriodes: 2 }), id: 'l1', document: 'livret.jpg' };
    const [a] = fusionnerAnnees([senclass], [depot]);
    expect(a.source).toBe('senclass');
    expect(a.moyenneAnnuelle).toBe(13);
    expect(a.document).toBe('livret.jpg');
  });
});

describe('formulaire de saisie', () => {
  const annee = (): AnneeCursus => {
    const a = anneeVide({ anneeScolaire: '2025-2026', niveau: '1ère', nbPeriodes: 2, matieres: [{ matiere: 'Français', coefficient: 4 }] });
    a.matieres[0].notes[0] = { note: 12.5, rang: 3 };
    a.moyenneAnnuelle = 11.25;
    return a;
  };

  it('aller-retour sans perte, notes écrites à la virgule', () => {
    const b = versBrouillon(annee());
    expect(b.matieres[0].notes[0]).toEqual({ note: '12,50', rang: '3' });
    const r = depuisBrouillon(b, { niveau: '1ère' });
    expect(r.erreurs).toEqual([]);
    expect(r.annee?.matieres[0].notes[0]).toEqual({ note: 12.5, rang: 3 });
    expect(r.annee?.moyenneAnnuelle).toBe(11.25);
  });

  it('chaque case invalide est nommée, rien n\'est enregistré', () => {
    const b = versBrouillon(annee());
    b.matieres[0].notes[1].note = '25';
    b.rangAnnuel = 'premier';
    b.anneeScolaire = '2025';
    const r = depuisBrouillon(b, { niveau: '1ère' });
    expect(r.annee).toBeUndefined();
    expect(r.erreurs).toEqual([
      'Année scolaire : au format 2025-2026',
      'Français S2 : « 25 » n\'est pas une note sur 20',
      'Rang annuel : « premier » n\'est pas un rang',
    ]);
  });

  it('une ligne de matière laissée sans nom est ignorée', () => {
    const b = versBrouillon(annee());
    b.matieres.push({ matiere: '  ', coefficient: '', notes: [{ note: '', rang: '' }, { note: '', rang: '' }], appreciation: '', professeur: '' });
    expect(depuisBrouillon(b, { niveau: '1ère' }).annee?.matieres).toHaveLength(1);
  });
});

describe('matière suivie', () => {
  it('une matière sans note, sans rang ni appréciation n\'est pas affichée', async () => {
    const { matiereRenseignee } = await import('./examens');
    const vide = { matiere: 'Espagnol', coefficient: 2, notes: [{ note: null, rang: null }, { note: null, rang: null }] };
    expect(matiereRenseignee(vide)).toBe(false);
    expect(matiereRenseignee({ ...vide, notes: [{ note: 11, rang: null }, { note: null, rang: null }] })).toBe(true);
    expect(matiereRenseignee({ ...vide, notes: [{ note: null, rang: 4 }, { note: null, rang: null }] })).toBe(true);
    expect(matiereRenseignee({ ...vide, appreciation: 'Absent' })).toBe(true);
  });
});
