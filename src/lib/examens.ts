import type { StudentRanking } from '@/hooks/useClassRanking';
import { ADMIS, REDOUBLE } from '@/lib/decisionPassage';
import { lirePiecesExigees, type PieceExigee } from '@/lib/examensPieces';
import { lireReglagesPrevision, type ReglagesPrevision } from '@/lib/examensPrevision';

// ═══════════════════════════════════════════════════════════════════════════
// EXAMENS NATIONAUX (Bac, BFEM) — mode classique
//
// Le DOSSIER SCOLAIRE d'un candidat, c'est le livret de chaque année du cycle :
//   • Bac  : 2nde, 1ère, Terminale ;
//   • BFEM : 6ème, 5ème, 4ème, 3ème.
//
// Chaque année a UNE source, affichée à l'école :
//   • senclass          — l'élève était là et l'école a publié ses bulletins :
//                         on reprend ces bulletins figés, mot pour mot ;
//   • senclass_calcule  — l'élève était là, rien de publié : recalcul avec la
//                         formule des bulletins (computeClassRanking) ;
//   • saisie            — saisie (ou corrigée) par l'école : élève venu d'une
//                         autre école, école nouvelle sur SenClass ;
//   • depot             — seulement un document (livret photographié…).
//
// Une année saisie remplace l'année SenClass de la même année scolaire.
// Une année absente n'est jamais comptée comme une année à zéro.
//
// Fonctions pures, testées dans examens.test.ts.
// Cahier des charges : docs/examens_nationaux_cahier_des_charges.md
// ═══════════════════════════════════════════════════════════════════════════

export type TypeExamen = 'bac' | 'bfem';

export const LIBELLE_EXAMEN: Record<TypeExamen, string> = { bac: 'Bac', bfem: 'BFEM' };

/** Le niveau des candidats de chaque examen. */
export const NIVEAU_EXAMEN: Record<TypeExamen, string> = { bac: 'Tle', bfem: '3ème' };

/** Les années du dossier scolaire, dans l'ordre du cycle. */
export const NIVEAUX_DU_CYCLE: Record<TypeExamen, string[]> = {
  bac: ['2nde', '1ère', 'Tle'],
  bfem: ['6ème', '5ème', '4ème', '3ème'],
};

/** « 2026-2027 » → 2027 : l'année civile de l'examen. */
export const anneeCivileExamen = (anneeScolaire: string): string =>
  anneeScolaire.match(/(\d{4})\s*$/)?.[1] ?? anneeScolaire;

export const nomParDefautSession = (type: TypeExamen, anneeScolaire: string): string =>
  `${LIBELLE_EXAMEN[type]} ${anneeCivileExamen(anneeScolaire)}`;

/** L'année scolaire qui précède : « 2026-2027 » → « 2025-2026 ». */
export const anneeScolairePrecedente = (anneeScolaire: string, ecart = 1): string | null => {
  const m = anneeScolaire.match(/^(\d{4})\s*-\s*(\d{4})$/);
  if (!m) return null;
  return `${Number(m[1]) - ecart}-${Number(m[2]) - ecart}`;
};

// ─── Le livret d'une année ──────────────────────────────────────────────────

export interface NoteDePeriode {
  note: number | null;
  rang: number | null;
}

export interface MatiereAnnee {
  matiere: string;
  coefficient: number | null;
  /** Une case par période de l'année (semestre ou trimestre), dans l'ordre. */
  notes: NoteDePeriode[];
  appreciation?: string;
  professeur?: string;
}

/**
 * Une matière a été suivie par l'élève si elle porte au moins une note, un
 * rang ou une appréciation. Les autres (matière de notre programme que son
 * ancienne école ne faisait pas) ne s'affichent ni ne s'impriment.
 */
export const matiereRenseignee = (m: MatiereAnnee): boolean =>
  m.notes.some(n => n.note !== null || n.rang !== null) || !!m.appreciation?.trim();

export interface ResultatPeriode {
  moyenne: number | null;
  rang: number | null;
}

export type SourceAnnee = 'senclass' | 'senclass_calcule' | 'saisie' | 'depot';

export const LIBELLE_SOURCE: Record<SourceAnnee, string> = {
  senclass: 'SenClass',
  senclass_calcule: 'SenClass (calculé)',
  saisie: "Saisie de l'école",
  depot: 'Document déposé',
};

export interface AnneeCursus {
  /** Ligne de cursus_annees (années saisies seulement). */
  id?: string;
  anneeScolaire: string;
  niveau: string;
  source: SourceAnnee;
  /** Année SenClass corrigée à la main. */
  reprisSenclass?: boolean;
  /** Établissement de l'époque ; absent = l'école elle-même. */
  etablissement?: string;
  classe?: string;
  serie?: string;
  effectif: number | null;
  nbPeriodes: number;
  /** Noms des périodes de l'époque (« Semestre 1 »…) quand on les connaît. */
  libellesPeriodes?: string[];
  matieres: MatiereAnnee[];
  periodes: ResultatPeriode[];
  moyenneAnnuelle: number | null;
  rangAnnuel: number | null;
  avis?: string;
  decision?: string;
  /** Chemin du document déposé (bucket « examens »). */
  document?: string;
}

/** Libellé d'une période quand l'année ne le donne pas : « Sem. 1 » ou « Trim. 1 ». */
export const libellePeriode = (annee: Pick<AnneeCursus, 'nbPeriodes' | 'libellesPeriodes'>, i: number): string =>
  annee.libellesPeriodes?.[i] ?? `${annee.nbPeriodes === 3 ? 'Trimestre' : 'Semestre'} ${i + 1}`;

/** Une année porte-t-elle des notes (au moins une moyenne ou une note) ? */
export const aDesNotes = (a: Pick<AnneeCursus, 'moyenneAnnuelle' | 'periodes' | 'matieres'>): boolean =>
  a.moyenneAnnuelle !== null
  || a.periodes.some(p => p.moyenne !== null)
  || a.matieres.some(m => m.notes.some(n => n.note !== null));

// ─── Une même matière, plusieurs noms ───────────────────────────────────────
// Les matières sont recopiées dans chaque classe et chaque période (table
// `subjects`) : d'une année à l'autre, « Maths » devient « Mathématiques »,
// « LV1 Anglais » devient « Anglais ». Pour relier la 2nde à la Terminale, on
// ramène chaque nom à une CLÉ. L'école peut corriger le rapprochement
// (réglage `correspondancesMatieres` de l'école : nom → clé).

const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');

const ALIAS: Record<string, string> = {
  math: 'mathematiques', maths: 'mathematiques', mathematique: 'mathematiques', mathematiques: 'mathematiques',
  svt: 'svt', 's v t': 'svt', 'sciences de la vie et de la terre': 'svt', 'science de la vie et de la terre': 'svt',
  pc: 'sciences physiques', 'sc physiques': 'sciences physiques', 'sc physique': 'sciences physiques',
  'sciences physiques': 'sciences physiques', 'science physique': 'sciences physiques', 'sciences physique': 'sciences physiques',
  'physique chimie': 'sciences physiques', 'physique et chimie': 'sciences physiques',
  hg: 'histoire geographie', 'h g': 'histoire geographie', 'hist geo': 'histoire geographie', 'histoire geo': 'histoire geographie',
  'histoire geographie': 'histoire geographie', 'histoire et geographie': 'histoire geographie',
  philo: 'philosophie', philosophie: 'philosophie',
  eps: 'eps', 'e p s': 'eps', 'education physique et sportive': 'eps', 'education physique': 'eps',
  francais: 'francais', 'langue francaise': 'francais',
};

/** Forme comparable d'un nom : minuscules, sans accents ni ponctuation, « LV1 » retiré. */
export const nomNormalise = (nom: string): string =>
  sansAccents(nom).toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^(lv|langue vivante)\s*\d\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();

/** La clé d'une matière : correspondance de l'école, sinon alias connu, sinon le nom normalisé. */
export const cleMatiere = (nom: string, correspondances: Record<string, string> = {}): string => {
  const n = nomNormalise(nom);
  return correspondances[n] ?? ALIAS[n] ?? n;
};

export const lireCorrespondances = (settings: Record<string, unknown> | null | undefined): Record<string, string> => {
  const brut = settings?.correspondancesMatieres;
  if (!brut || typeof brut !== 'object') return {};
  const sortie: Record<string, string> = {};
  for (const [k, v] of Object.entries(brut as Record<string, unknown>)) {
    if (typeof v === 'string' && v.trim()) sortie[k] = v;
  }
  return sortie;
};

// ─── Années vécues dans SenClass ────────────────────────────────────────────

export interface PeriodeClassee {
  nom: string;
  /** Classement de TOUTE la classe sur la période (bulletin publié ou recalcul). */
  classement: StudentRanking[];
}

/** Rang dans un ensemble de valeurs, ex æquo partagés (comme les bulletins). */
const rangDans = (valeurs: number[], v: number): number => 1 + valeurs.filter(x => x > v).length;

/**
 * Le livret d'une année vécue dans SenClass, à partir du classement de la
 * classe à chaque période. Les nombres sont ceux des bulletins : moyenne de
 * chaque matière (μ_mat), rang dans la matière, moyenne et rang de la période,
 * puis moyenne annuelle = moyenne des moyennes des périodes où l'élève a des
 * notes (comme averageAcrossPeriods).
 */
export const anneeDepuisClassements = (o: {
  enrollmentId: string;
  anneeScolaire: string;
  niveau: string;
  classe?: string;
  serie?: string;
  source: 'senclass' | 'senclass_calcule';
  periodes: PeriodeClassee[];
  /** Décision de fin d'année, si le bulletin la porte. */
  decision?: string;
}): AnneeCursus | null => {
  const periodes = o.periodes.filter(p => p.classement.some(r => r.studentId === o.enrollmentId));
  if (periodes.length === 0) return null;

  const matieres: MatiereAnnee[] = [];
  const indexMatiere = new Map<string, number>();
  const resultats: ResultatPeriode[] = [];
  let effectif = 0;

  periodes.forEach((p, i) => {
    const moi = p.classement.find(r => r.studentId === o.enrollmentId)!;
    effectif = Math.max(effectif, p.classement.length);
    resultats.push({ moyenne: moi.totalCoef > 0 ? moi.averageGeneral : null, rang: moi.totalCoef > 0 ? moi.rank : null });
    for (const d of moi.subjectDetails) {
      if (!indexMatiere.has(d.subjectName)) {
        indexMatiere.set(d.subjectName, matieres.length);
        matieres.push({ matiere: d.subjectName, coefficient: d.coef, notes: periodes.map(() => ({ note: null, rang: null })) });
      }
      const m = matieres[indexMatiere.get(d.subjectName)!];
      if (d.muMat === null) continue;
      const valeurs = p.classement.flatMap(r => r.subjectDetails.filter(s => s.subjectName === d.subjectName && s.muMat !== null).map(s => s.muMat!));
      m.notes[i] = { note: d.muMat, rang: rangDans(valeurs, d.muMat) };
    }
  });

  // Moyenne annuelle et rang : sur les élèves de la classe, période par période.
  const parEleve = new Map<string, number[]>();
  for (const p of periodes) for (const r of p.classement) {
    if (r.totalCoef <= 0) continue;
    if (!parEleve.has(r.studentId)) parEleve.set(r.studentId, []);
    parEleve.get(r.studentId)!.push(r.averageGeneral);
  }
  const annuelles = [...parEleve.entries()].map(([id, v]) => ({ id, moyenne: v.reduce((s, x) => s + x, 0) / v.length }));
  const mienne = annuelles.find(a => a.id === o.enrollmentId);

  return {
    anneeScolaire: o.anneeScolaire,
    niveau: o.niveau,
    source: o.source,
    classe: o.classe,
    serie: o.serie,
    effectif: effectif || null,
    nbPeriodes: periodes.length,
    libellesPeriodes: periodes.map(p => p.nom),
    matieres,
    periodes: resultats,
    moyenneAnnuelle: mienne ? mienne.moyenne : null,
    rangAnnuel: mienne ? rangDans(annuelles.map(a => a.moyenne), mienne.moyenne) : null,
    decision: o.decision,
  };
};

// ─── Années saisies par l'école ─────────────────────────────────────────────

const moyennePonderee = (paires: { note: number; coef: number }[]): number | null => {
  const total = paires.reduce((s, p) => s + p.coef, 0);
  return total > 0 ? paires.reduce((s, p) => s + p.note * p.coef, 0) / total : null;
};

/**
 * Les moyennes que l'on peut DÉDUIRE des notes saisies : celle de chaque
 * période (notes × coefficients), puis l'annuelle (moyenne des périodes
 * connues). Une moyenne saisie à la main l'emporte toujours ; une matière
 * sans note ne compte pas zéro.
 */
export const moyennesDeduites = (a: Pick<AnneeCursus, 'nbPeriodes' | 'matieres' | 'periodes' | 'moyenneAnnuelle'>): {
  periodes: (number | null)[];
  annuelle: number | null;
} => {
  const periodes = Array.from({ length: a.nbPeriodes }, (_, i) => {
    const saisie = a.periodes[i]?.moyenne ?? null;
    if (saisie !== null) return saisie;
    return moyennePonderee(a.matieres.flatMap(m => {
      const n = m.notes[i]?.note;
      return n !== null && n !== undefined ? [{ note: n, coef: m.coefficient ?? 1 }] : [];
    }));
  });
  const connues = periodes.filter((p): p is number => p !== null);
  const annuelle = a.moyenneAnnuelle ?? (connues.length ? connues.reduce((s, x) => s + x, 0) / connues.length : null);
  return { periodes, annuelle };
};

/** Moyenne annuelle d'une matière (moyenne de ses périodes notées). */
export const moyenneMatiere = (m: MatiereAnnee): number | null => {
  const n = m.notes.map(x => x.note).filter((x): x is number => x !== null);
  return n.length ? n.reduce((s, x) => s + x, 0) / n.length : null;
};

/**
 * Rangs d'une classe saisie d'un coup : pour chaque matière et période, puis
 * pour chaque moyenne de période et l'annuelle. Seules les cases SANS rang
 * sont remplies : un rang officiel saisi (élève venu d'ailleurs) est gardé.
 */
export const calculerRangs = (annees: AnneeCursus[]): AnneeCursus[] => {
  const deduites = annees.map(moyennesDeduites);
  return annees.map((a, ia) => {
    const matieres = a.matieres.map(m => ({
      ...m,
      notes: m.notes.map((n, ip) => {
        if (n.rang !== null || n.note === null) return n;
        const valeurs = annees.flatMap(b => b.matieres
          .filter(x => x.matiere === m.matiere)
          .map(x => x.notes[ip]?.note)
          .filter((x): x is number => x !== null && x !== undefined));
        return { ...n, rang: rangDans(valeurs, n.note) };
      }),
    }));
    const periodes = Array.from({ length: a.nbPeriodes }, (_, ip) => {
      const p = a.periodes[ip] ?? { moyenne: null, rang: null };
      const moy = deduites[ia].periodes[ip];
      if (p.rang !== null || moy === null) return p;
      const valeurs = deduites.map(d => d.periodes[ip]).filter((x): x is number => x !== null);
      return { ...p, rang: rangDans(valeurs, moy) };
    });
    const annuelle = deduites[ia].annuelle;
    const rangAnnuel = a.rangAnnuel !== null || annuelle === null ? a.rangAnnuel
      : rangDans(deduites.map(d => d.annuelle).filter((x): x is number => x !== null), annuelle);
    return { ...a, matieres, periodes, rangAnnuel };
  });
};

/** Décision proposée d'après la moyenne annuelle et le seuil de passage du cycle (Paramètres → Scolarité). */
export const decisionProposee = (moyenneAnnuelle: number | null, seuil: number): string | undefined =>
  moyenneAnnuelle === null ? undefined : moyenneAnnuelle >= seuil ? ADMIS : REDOUBLE;

// ─── Le dossier d'un candidat ───────────────────────────────────────────────

/**
 * Les années saisies remplacent les années SenClass de même année scolaire.
 * Exception : une ligne SANS note (seulement un document déposé) ne remplace
 * pas les notes de SenClass, elle leur joint son document.
 */
export const fusionnerAnnees = (senclass: AnneeCursus[], saisies: AnneeCursus[]): AnneeCursus[] => {
  const parAnnee = new Map<string, AnneeCursus>();
  for (const a of senclass) parAnnee.set(a.anneeScolaire, a);
  for (const a of saisies) {
    const existante = parAnnee.get(a.anneeScolaire);
    parAnnee.set(a.anneeScolaire, existante && !aDesNotes(a) && existante.source !== 'saisie'
      ? { ...existante, id: a.id, document: a.document }
      : a);
  }
  return [...parAnnee.values()].sort((a, b) => a.anneeScolaire.localeCompare(b.anneeScolaire));
};

export type EtatAnnee = 'notes' | 'document' | 'manquante';

export interface LigneDossier {
  niveau: string;
  /** L'année retenue pour ce niveau : la plus récente (un redoublant en a deux). */
  annee?: AnneeCursus;
  etat: EtatAnnee;
}

/**
 * Une ligne par année du dossier, dans l'ordre : les années du cycle AVANT
 * celle de l'examen (2nde, 1ère ; 6ème → 4ème). Le dossier se dépose avant
 * même le premier semestre de la Tle ou de la 3ème : cette année n'y figure pas.
 */
export const lignesDossier = (type: TypeExamen, annees: AnneeCursus[]): LigneDossier[] =>
  NIVEAUX_DU_CYCLE[type].filter(n => n !== NIVEAU_EXAMEN[type]).map(niveau => {
    const annee = annees.filter(a => a.niveau === niveau).sort((a, b) => b.anneeScolaire.localeCompare(a.anneeScolaire))[0];
    const etat: EtatAnnee = !annee ? 'manquante' : aDesNotes(annee) ? 'notes' : annee.document ? 'document' : 'manquante';
    return { niveau, annee, etat };
  });

/** Le dossier est complet quand chaque année du dossier a des notes ou un document. */
export const dossierComplet = (lignes: LigneDossier[]): boolean => lignes.every(l => l.etat !== 'manquante');

// ─── Lecture / écriture de cursus_annees ────────────────────────────────────

const nombre = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const texte = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const anneeDepuisLigne = (r: any): AnneeCursus => {
  const nbPeriodes = Math.min(3, Math.max(1, Number(r.nb_periodes) || 2));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const matieres: MatiereAnnee[] = (Array.isArray(r.matieres) ? r.matieres : []).filter((m: any) => m && typeof m.matiere === 'string')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((m: any) => ({
      matiere: m.matiere,
      coefficient: nombre(m.coefficient),
      notes: Array.from({ length: nbPeriodes }, (_, i) => ({ note: nombre(m.notes?.[i]?.note), rang: nombre(m.notes?.[i]?.rang) })),
      appreciation: texte(m.appreciation),
      professeur: texte(m.professeur),
    }));
  const annee: AnneeCursus = {
    id: r.id,
    anneeScolaire: r.annee_scolaire,
    niveau: r.niveau,
    source: 'saisie',
    reprisSenclass: !!r.repris_senclass,
    etablissement: texte(r.etablissement),
    classe: texte(r.classe),
    serie: texte(r.serie),
    effectif: nombre(r.effectif),
    nbPeriodes,
    matieres,
    periodes: Array.from({ length: nbPeriodes }, (_, i) => ({ moyenne: nombre(r.periodes?.[i]?.moyenne), rang: nombre(r.periodes?.[i]?.rang) })),
    moyenneAnnuelle: nombre(r.moyenne_annuelle),
    rangAnnuel: nombre(r.rang_annuel),
    avis: texte(r.avis),
    decision: texte(r.decision),
    document: texte(r.document),
  };
  if (!aDesNotes(annee) && annee.document) annee.source = 'depot';
  return annee;
};

const arrondi2 = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);

export const ligneDepuisAnnee = (a: AnneeCursus, schoolId: string, studentProfileId: string): Record<string, unknown> => ({
  school_id: schoolId,
  student_profile_id: studentProfileId,
  annee_scolaire: a.anneeScolaire,
  niveau: a.niveau,
  repris_senclass: !!a.reprisSenclass,
  etablissement: a.etablissement?.trim() || null,
  classe: a.classe?.trim() || null,
  serie: a.serie?.trim() || null,
  effectif: a.effectif && a.effectif > 0 ? Math.round(a.effectif) : null,
  nb_periodes: a.nbPeriodes,
  matieres: a.matieres
    .filter(m => m.matiere.trim())
    .map(m => ({
      matiere: m.matiere.trim(),
      coefficient: m.coefficient,
      notes: m.notes.slice(0, a.nbPeriodes).map(n => ({ note: arrondi2(n.note), rang: n.rang })),
      appreciation: m.appreciation?.trim() || null,
      professeur: m.professeur?.trim() || null,
    })),
  periodes: a.periodes.slice(0, a.nbPeriodes).map(p => ({ moyenne: arrondi2(p.moyenne), rang: p.rang })),
  moyenne_annuelle: arrondi2(a.moyenneAnnuelle),
  rang_annuel: a.rangAnnuel,
  avis: a.avis?.trim() || null,
  decision: a.decision?.trim() || null,
  document: a.document || null,
  updated_at: new Date().toISOString(),
});

/** Une année vide, prête à saisir, avec les matières proposées. */
export const anneeVide = (o: {
  anneeScolaire: string; niveau: string; nbPeriodes: number;
  matieres?: { matiere: string; coefficient: number | null }[];
  etablissement?: string; classe?: string; serie?: string;
}): AnneeCursus => ({
  anneeScolaire: o.anneeScolaire,
  niveau: o.niveau,
  source: 'saisie',
  etablissement: o.etablissement,
  classe: o.classe,
  serie: o.serie,
  effectif: null,
  nbPeriodes: o.nbPeriodes,
  matieres: (o.matieres ?? []).map(m => ({
    matiere: m.matiere, coefficient: m.coefficient,
    notes: Array.from({ length: o.nbPeriodes }, () => ({ note: null, rang: null })),
  })),
  periodes: Array.from({ length: o.nbPeriodes }, () => ({ moyenne: null, rang: null })),
  moyenneAnnuelle: null,
  rangAnnuel: null,
});

/** Change le nombre de périodes en gardant les notes déjà saisies. */
export const redimensionnerPeriodes = (a: AnneeCursus, nbPeriodes: number): AnneeCursus => ({
  ...a,
  nbPeriodes,
  libellesPeriodes: undefined,
  matieres: a.matieres.map(m => ({
    ...m,
    notes: Array.from({ length: nbPeriodes }, (_, i) => m.notes[i] ?? { note: null, rang: null }),
  })),
  periodes: Array.from({ length: nbPeriodes }, (_, i) => a.periodes[i] ?? { moyenne: null, rang: null }),
});

/** Lit une note tapée : « 12,5 » ou « 12.5 », entre 0 et 20 ; vide = pas de note ; autre = invalide. */
export const lireNote = (saisie: string): number | null | 'invalide' => {
  const t = saisie.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || n > 20) return 'invalide';
  return n;
};

/** Lit un rang tapé : entier strictement positif ; vide = pas de rang. */
export const lireRang = (saisie: string): number | null | 'invalide' => {
  const t = saisie.trim().replace(/(er|e|ème|eme)$/i, '');
  if (t === '') return null;
  const n = Number(t);
  return Number.isInteger(n) && n > 0 ? n : 'invalide';
};

export const formatNote = (n: number | null | undefined): string =>
  n === null || n === undefined ? '' : n.toFixed(2).replace('.', ',');

// ─── Réglages d'une session ─────────────────────────────────────────────────

export interface ReglagesSession {
  /** Examens internes (grade_periods de type « exam ») comptés comme examen blanc. */
  examensBlancs: string[];
  /** Pièces à fournir, fixées par l'école (src/lib/examensPieces.ts). */
  pieces: PieceExigee[];
  /** Seuils et poids de la prévision (src/lib/examensPrevision.ts). */
  prevision: ReglagesPrevision;
}

export const lireReglagesSession = (v: unknown): ReglagesSession => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    examensBlancs: Array.isArray(o.examensBlancs) ? o.examensBlancs.filter((x): x is string => typeof x === 'string') : [],
    pieces: lirePiecesExigees(o.pieces),
    prevision: lireReglagesPrevision(o.prevision),
  };
};

// ─── Formulaire de saisie d'une année (cases texte) ─────────────────────────

export interface BrouillonAnnee {
  anneeScolaire: string;
  etablissement: string;
  classe: string;
  serie: string;
  effectif: string;
  nbPeriodes: number;
  matieres: { matiere: string; coefficient: string; notes: { note: string; rang: string }[]; appreciation: string; professeur: string }[];
  periodes: { moyenne: string; rang: string }[];
  moyenneAnnuelle: string;
  rangAnnuel: string;
  decision: string;
  avis: string;
}

const enTexte = (n: number | null | undefined): string => (n === null || n === undefined ? '' : String(n).replace('.', ','));

export const versBrouillon = (a: AnneeCursus): BrouillonAnnee => ({
  anneeScolaire: a.anneeScolaire,
  etablissement: a.etablissement ?? '',
  classe: a.classe ?? '',
  serie: a.serie ?? '',
  effectif: a.effectif ? String(a.effectif) : '',
  nbPeriodes: a.nbPeriodes,
  matieres: a.matieres.map(m => ({
    matiere: m.matiere,
    coefficient: enTexte(m.coefficient),
    notes: Array.from({ length: a.nbPeriodes }, (_, i) => ({
      note: m.notes[i]?.note === null || m.notes[i]?.note === undefined ? '' : formatNote(m.notes[i].note),
      rang: enTexte(m.notes[i]?.rang),
    })),
    appreciation: m.appreciation ?? '',
    professeur: m.professeur ?? '',
  })),
  periodes: Array.from({ length: a.nbPeriodes }, (_, i) => ({
    moyenne: a.periodes[i]?.moyenne === null || a.periodes[i]?.moyenne === undefined ? '' : formatNote(a.periodes[i].moyenne),
    rang: enTexte(a.periodes[i]?.rang),
  })),
  moyenneAnnuelle: a.moyenneAnnuelle === null ? '' : formatNote(a.moyenneAnnuelle),
  rangAnnuel: enTexte(a.rangAnnuel),
  decision: a.decision ?? '',
  avis: a.avis ?? '',
});

/**
 * Relit le formulaire. Toute case mal remplie est NOMMÉE dans les erreurs —
 * rien n'est deviné ni enregistré à moitié.
 */
export const depuisBrouillon = (b: BrouillonAnnee, base: Pick<AnneeCursus, 'niveau' | 'id' | 'reprisSenclass' | 'document' | 'libellesPeriodes'>):
  { annee: AnneeCursus; erreurs: [] } | { annee?: undefined; erreurs: string[] } => {
  const erreurs: string[] = [];
  const nomPeriode = (i: number) => (b.nbPeriodes === 3 ? `T${i + 1}` : `S${i + 1}`);
  const note = (t: string, ou: string): number | null => {
    const n = lireNote(t);
    if (n === 'invalide') { erreurs.push(`${ou} : « ${t} » n'est pas une note sur 20`); return null; }
    return n;
  };
  const rang = (t: string, ou: string): number | null => {
    const n = lireRang(t);
    if (n === 'invalide') { erreurs.push(`${ou} : « ${t} » n'est pas un rang`); return null; }
    return n;
  };
  if (!/^\d{4}-\d{4}$/.test(b.anneeScolaire.trim())) erreurs.push('Année scolaire : au format 2025-2026');
  const effectif = b.effectif.trim() === '' ? null : Number(b.effectif);
  if (effectif !== null && !(Number.isInteger(effectif) && effectif > 0)) erreurs.push(`Effectif : « ${b.effectif} » n'est pas un nombre d'élèves`);

  const matieres: MatiereAnnee[] = b.matieres.filter(m => m.matiere.trim()).map(m => {
    const coefTexte = m.coefficient.trim().replace(',', '.');
    const coef = coefTexte === '' ? null : Number(coefTexte);
    if (coef !== null && !(Number.isFinite(coef) && coef > 0)) erreurs.push(`${m.matiere} : coefficient « ${m.coefficient} » invalide`);
    return {
      matiere: m.matiere.trim(),
      coefficient: coef !== null && Number.isFinite(coef) && coef > 0 ? coef : null,
      notes: Array.from({ length: b.nbPeriodes }, (_, i) => ({
        note: note(m.notes[i]?.note ?? '', `${m.matiere} ${nomPeriode(i)}`),
        rang: rang(m.notes[i]?.rang ?? '', `${m.matiere} ${nomPeriode(i)} (rang)`),
      })),
      appreciation: m.appreciation.trim() || undefined,
      professeur: m.professeur.trim() || undefined,
    };
  });
  const periodes = Array.from({ length: b.nbPeriodes }, (_, i) => ({
    moyenne: note(b.periodes[i]?.moyenne ?? '', `Moyenne ${nomPeriode(i)}`),
    rang: rang(b.periodes[i]?.rang ?? '', `Rang ${nomPeriode(i)}`),
  }));
  const moyenneAnnuelle = note(b.moyenneAnnuelle, 'Moyenne annuelle');
  const rangAnnuel = rang(b.rangAnnuel, 'Rang annuel');
  if (erreurs.length) return { erreurs };

  const annee: AnneeCursus = {
    id: base.id,
    anneeScolaire: b.anneeScolaire.trim(),
    niveau: base.niveau,
    source: 'saisie',
    reprisSenclass: base.reprisSenclass,
    etablissement: b.etablissement.trim() || undefined,
    classe: b.classe.trim() || undefined,
    serie: b.serie.trim() || undefined,
    effectif,
    nbPeriodes: b.nbPeriodes,
    libellesPeriodes: base.libellesPeriodes?.length === b.nbPeriodes ? base.libellesPeriodes : undefined,
    matieres,
    periodes,
    moyenneAnnuelle,
    rangAnnuel,
    avis: b.avis.trim() || undefined,
    decision: b.decision.trim() || undefined,
    document: base.document,
  };
  if (!aDesNotes(annee) && annee.document) annee.source = 'depot';
  return { annee, erreurs: [] };
};

/** L'année scolaire présumée d'un niveau du cycle, comptée à rebours depuis l'année de l'examen (sans redoublement). */
export const anneeScolaireDuNiveau = (type: TypeExamen, anneeExamen: string, niveau: string): string => {
  const cycle = NIVEAUX_DU_CYCLE[type];
  const ecart = cycle.indexOf(NIVEAU_EXAMEN[type]) - cycle.indexOf(niveau);
  return (ecart >= 0 ? anneeScolairePrecedente(anneeExamen, ecart) : null) ?? anneeExamen;
};
