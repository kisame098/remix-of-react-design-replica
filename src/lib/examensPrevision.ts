import { computeBacMention } from '@/lib/bacMention';

// ═══════════════════════════════════════════════════════════════════════════
// PRÉVISIONS — chances d'être admis à l'examen (cahier des charges §5).
//
// Modèle bayésien hiérarchique + simulation de Monte-Carlo, en fonctions
// pures (aucun accès aux données ici : voir examensPrevisionDonnees.ts).
//
// Couche 1 — le niveau de l'élève dans chaque matière (θ). Chaque note est une
//   mesure bruitée de θ. Le bruit de chaque type de note (devoir, composition,
//   examen blanc) est MESURÉ dans les notes de l'école ; le point de départ
//   est la moyenne de la classe (contraction : peu de notes → proche de la
//   classe, beaucoup de notes → les notes de l'élève décident). Une tendance
//   (pente) est estimée puis ramenée vers zéro selon sa précision. Les années
//   passées, si elles sont fournies, pèsent pour une part réglable.
//   Avant tout, les notes sont ramenées à l'échelle de l'examen : l'écart
//   moyen entre devoirs et compositions (et, s'il y a des examens blancs,
//   entre compositions et examens blancs) est MESURÉ dans l'école et retiré —
//   les devoirs, où l'on se rattrape, ne gonflent plus le niveau.
// Régularité — chaque élève a sa propre dispersion : un élève à 14, 15,5,
//   16, 17 et un élève à 19, 11, 20, 7, 13 n'ont pas les mêmes chances pour
//   une même moyenne. Sa dispersion est mesurée sur ses notes puis ramenée
//   vers celle de l'école (d'autant moins qu'il a de notes) ; elle élargit
//   son incertitude et l'aléa de son jour d'examen.
// Couche 2 — le jour de l'examen : une « forme du jour » commune à toutes les
//   épreuves d'un élève (mesurée sur l'école : covariance des écarts d'un
//   même élève entre matières d'une même composition), plus un aléa par
//   épreuve (le bruit d'une composition).
// Couche 3 — 10 000 examens simulés par élève, tirages fixés par élève (le
//   même calcul redonne toujours le même résultat). Les matières à renforcer
//   se mesurent sur LES MÊMES tirages, +2 points dans une matière.
// Couche 4 — calibration sur les résultats officiels (examensResultats.ts) :
//   l'écart école/examen et la dispersion, appris des sessions passées,
//   ajustent les examens simulés.
// Couche 5 — repère national (examensReperesNationaux.ts) : le taux de
//   réussite de la série au niveau national tire le taux prévu de l'école
//   vers lui, pour une part réglable, d'autant moins que l'école a déjà des
//   résultats officiels à elle.
//
// C'est une ESTIMATION, une aide au suivi — jamais une décision.
// ═══════════════════════════════════════════════════════════════════════════

export type TypeNote = 'devoir' | 'composition' | 'blanc';

export interface Observation {
  valeur: number;
  type: TypeNote;
  /** Position dans l'année (périodes dans l'ordre, devoirs avant composition). */
  t: number;
}

export interface MatiereObservee {
  /** Clé qui regroupe une discipline d'une période à l'autre. */
  cle: string;
  nom: string;
  coefficient: number;
  observations: Observation[];
  /** Moyennes annuelles des années passées du cycle, la plus récente d'abord. */
  anterieures: number[];
}

export interface EleveObserve {
  id: string;
  classId: string;
  matieres: MatiereObservee[];
}

export interface ReglagesPrevision {
  /** Moyenne d'admission au premier tour. */
  seuilAdmission: number;
  /** Moyenne donnant accès au second tour ; null = pas de second tour calculé. */
  seuilSecondTour: number | null;
  /** Part des années passées dans le niveau estimé (0 à 1). */
  poidsAnterieur: number;
  /** En dessous : « En danger ». */
  seuilDanger: number;
  /** Au-dessus : « En bonne voie » ; entre les deux : « À surveiller ». */
  seuilBonneVoie: number;
  /** Une discipline est signalée quand plus que cette part de la classe est sous 10. */
  partFaibleSignalee: number;
  /** Part du repère national (taux de la série) dans le taux prévu, 0 = ignoré. */
  poidsNational: number;
}

/**
 * Réglages par défaut. Le seuil d'admission (10/20) est celui des mentions du
 * Bac (bacMention.ts). Les autres sont les propositions du cahier des charges
 * (§5.2 à §5.5), validées au lancement du module — tous modifiables par
 * l'école. Le second tour n'est pas calculé tant que l'école n'a pas fixé son
 * seuil.
 */
export const REGLAGES_PREVISION_DEFAUT: ReglagesPrevision = {
  seuilAdmission: 10,
  seuilSecondTour: null,
  poidsAnterieur: 0.25,
  seuilDanger: 0.4,
  seuilBonneVoie: 0.7,
  partFaibleSignalee: 0.4,
  poidsNational: 0.5,
};

const nombreEntre = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined;

export const lireReglagesPrevision = (v: unknown): ReglagesPrevision => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const d = REGLAGES_PREVISION_DEFAUT;
  const r: ReglagesPrevision = {
    seuilAdmission: nombreEntre(o.seuilAdmission, 0, 20) ?? d.seuilAdmission,
    seuilSecondTour: o.seuilSecondTour === null ? null : nombreEntre(o.seuilSecondTour, 0, 20) ?? d.seuilSecondTour,
    poidsAnterieur: nombreEntre(o.poidsAnterieur, 0, 0.9) ?? d.poidsAnterieur,
    seuilDanger: nombreEntre(o.seuilDanger, 0, 1) ?? d.seuilDanger,
    seuilBonneVoie: nombreEntre(o.seuilBonneVoie, 0, 1) ?? d.seuilBonneVoie,
    partFaibleSignalee: nombreEntre(o.partFaibleSignalee, 0, 1) ?? d.partFaibleSignalee,
    poidsNational: nombreEntre(o.poidsNational, 0, 1) ?? d.poidsNational,
  };
  if (r.seuilSecondTour !== null && r.seuilSecondTour >= r.seuilAdmission) r.seuilSecondTour = null;
  if (r.seuilBonneVoie < r.seuilDanger) r.seuilBonneVoie = r.seuilDanger;
  return r;
};

// ─── Couche 1 : paramètres mesurés sur l'école ──────────────────────────────

export interface ParametresEcole {
  /** Variance du bruit de chaque type de note. */
  bruit: Record<TypeNote, number>;
  /** Point de départ de chaque matière, par classe : moyenne et dispersion des niveaux. */
  aPriori: Map<string, { moyenne: number; variance: number }>;
  /** Dispersion des pentes réelles (pour ramener une pente vers zéro). */
  variancePente: number;
  /** Variance de la forme du jour, commune aux épreuves d'un élève. */
  formeDuJour: number;
  /** Points ajoutés à chaque type de note pour la ramener à l'échelle de l'examen (mesurés). */
  echelle: { devoir: number; composition: number; blanc: number; annuelle: number; reference: 'blanc' | 'composition' };
  /** Dispersion propre de chaque élève, rapportée à celle de l'école (1 = habituelle). */
  regularite: Map<string, number>;
}

/** Plancher numérique d'une variance (0,5 point d'écart-type) : évite une division par zéro. */
const PLANCHER = 0.25;
const moyenne = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;
const cleAPriori = (classId: string, cle: string) => `${classId}|${cle}`;

/** Le bruit de chaque type : dispersion des notes d'un même élève dans une même matière. */
const mesurerBruit = (eleves: EleveObserve[]): Record<TypeNote, number> => {
  const ss: Record<TypeNote | 'tout', number> = { devoir: 0, composition: 0, blanc: 0, tout: 0 };
  const ddl: Record<TypeNote | 'tout', number> = { devoir: 0, composition: 0, blanc: 0, tout: 0 };
  for (const e of eleves) for (const m of e.matieres) {
    const ajouter = (cle: TypeNote | 'tout', v: number[]) => {
      if (v.length < 2) return;
      const mu = moyenne(v);
      ss[cle] += v.reduce((s, x) => s + (x - mu) ** 2, 0);
      ddl[cle] += v.length - 1;
    };
    for (const type of ['devoir', 'composition', 'blanc'] as TypeNote[]) ajouter(type, m.observations.filter(o => o.type === type).map(o => o.valeur));
    ajouter('tout', m.observations.map(o => o.valeur));
  }
  const commun = ddl.tout > 0 ? Math.max(PLANCHER, ss.tout / ddl.tout) : 4;
  // Un type trop peu représenté (moins de 10 degrés de liberté) prend le bruit commun.
  const type = (t: TypeNote) => (ddl[t] >= 10 ? Math.max(PLANCHER, ss[t] / ddl[t]) : commun);
  return { devoir: type('devoir'), composition: type('composition'), blanc: type('blanc') };
};

interface Resume { moyenne: number; variance: number; n: number }

/** Moyenne pondérée par la précision des notes d'un élève dans une matière. */
const resumer = (obs: Observation[], bruit: Record<TypeNote, number>): Resume | null => {
  if (!obs.length) return null;
  let p = 0, s = 0;
  for (const o of obs) { const w = 1 / bruit[o.type]; p += w; s += w * o.valeur; }
  return { moyenne: s / p, variance: 1 / p, n: obs.length };
};

const mesurerAPriori = (eleves: EleveObserve[], bruit: Record<TypeNote, number>) => {
  const groupes = new Map<string, Resume[]>();
  const ajouter = (cle: string, r: Resume) => { const g = groupes.get(cle) ?? []; g.push(r); groupes.set(cle, g); };
  for (const e of eleves) for (const m of e.matieres) {
    const r = resumer(m.observations, bruit);
    if (!r) continue;
    ajouter(cleAPriori(e.classId, m.cle), r);
    ajouter(cleAPriori('*', m.cle), r);
  }
  const aPriori = new Map<string, { moyenne: number; variance: number }>();
  for (const [cle, rs] of groupes) {
    if (rs.length < 3) continue;
    const mu = moyenne(rs.map(r => r.moyenne));
    const dispersion = rs.reduce((s, r) => s + (r.moyenne - mu) ** 2, 0) / (rs.length - 1);
    // Dispersion des niveaux réels = dispersion observée − part due au bruit des notes.
    const variance = Math.max(PLANCHER, dispersion - moyenne(rs.map(r => r.variance)));
    aPriori.set(cle, { moyenne: mu, variance });
  }
  return aPriori;
};

interface Pente { pente: number; variance: number; tMoyen: number }

/** Pente des notes dans le temps (moindres carrés pondérés), avec sa précision. */
const penteBrute = (obs: Observation[], bruit: Record<TypeNote, number>): Pente | null => {
  if (obs.length < 3) return null;
  let p = 0, st = 0;
  for (const o of obs) { const w = 1 / bruit[o.type]; p += w; st += w * o.t; }
  const tMoyen = st / p;
  let sxx = 0, sxy = 0, sy = 0;
  for (const o of obs) sy += o.valeur / bruit[o.type];
  const yMoyen = sy / p;
  for (const o of obs) { const w = 1 / bruit[o.type]; sxx += w * (o.t - tMoyen) ** 2; sxy += w * (o.t - tMoyen) * (o.valeur - yMoyen); }
  if (sxx < 1e-9) return null;
  return { pente: sxy / sxx, variance: 1 / sxx, tMoyen };
};

const mesurerVariancePente = (eleves: EleveObserve[], bruit: Record<TypeNote, number>): number => {
  const pentes = eleves.flatMap(e => e.matieres.map(m => penteBrute(m.observations, bruit)).filter((x): x is Pente => !!x));
  if (pentes.length < 5) return 0;
  const mu = moyenne(pentes.map(x => x.pente));
  const dispersion = pentes.reduce((s, x) => s + (x.pente - mu) ** 2, 0) / (pentes.length - 1);
  return Math.max(0, dispersion - moyenne(pentes.map(x => x.variance)));
};

/**
 * Forme du jour : covariance moyenne, entre matières, des écarts d'un élève à
 * son propre niveau sur une même composition (ou un même examen blanc). Un
 * mauvais jour touche plusieurs épreuves à la fois.
 */
const mesurerFormeDuJour = (eleves: EleveObserve[], bruit: Record<TypeNote, number>): number => {
  let somme = 0, paires = 0;
  for (const e of eleves) {
    const parSeance = new Map<string, number[]>();
    for (const m of e.matieres) {
      const r = resumer(m.observations, bruit);
      if (!r || r.n < 2) continue;
      for (const o of m.observations) {
        if (o.type === 'devoir') continue;
        const k = `${o.type}|${o.t}`;
        const l = parSeance.get(k) ?? [];
        l.push(o.valeur - r.moyenne);
        parSeance.set(k, l);
      }
    }
    for (const ecarts of parSeance.values()) {
      for (let i = 0; i < ecarts.length; i++) for (let j = i + 1; j < ecarts.length; j++) { somme += ecarts[i] * ecarts[j]; paires++; }
    }
  }
  return paires >= 20 ? Math.max(0, somme / paires) : 0;
};

/** Il faut au moins ce nombre de paires pour mesurer un écart entre types de notes. */
const PAIRES_MIN = 20;

/**
 * Écart moyen entre types de notes, chez un même élève et dans une même
 * matière : devoirs d'une période − composition de cette période ; examens
 * blancs − compositions. Les notes sont ramenées à l'échelle de l'examen
 * blanc s'il y en a assez, sinon à celle de la composition.
 */
const mesurerEchelle = (eleves: EleveObserve[]): ParametresEcole['echelle'] => {
  const devoirs: number[] = [], blancs: number[] = [];
  for (const e of eleves) for (const m of e.matieres) {
    const parPeriode = new Map<number, { d: number[]; c: number[] }>();
    for (const o of m.observations) {
      if (o.type === 'blanc') continue;
      const k = Math.floor(o.t);
      const g = parPeriode.get(k) ?? { d: [], c: [] };
      (o.type === 'devoir' ? g.d : g.c).push(o.valeur);
      parPeriode.set(k, g);
    }
    for (const g of parPeriode.values()) if (g.d.length && g.c.length) devoirs.push(moyenne(g.d) - moyenne(g.c));
    const b = m.observations.filter(o => o.type === 'blanc').map(o => o.valeur);
    const c = m.observations.filter(o => o.type === 'composition').map(o => o.valeur);
    if (b.length && c.length) blancs.push(moyenne(b) - moyenne(c));
  }
  const devoirSurCompo = devoirs.length >= PAIRES_MIN ? moyenne(devoirs) : 0;
  const blancSurCompo = blancs.length >= PAIRES_MIN ? moyenne(blancs) : null;
  const versCompo = { devoir: -devoirSurCompo, composition: 0 };
  const plus = blancSurCompo ?? 0;
  const devoir = versCompo.devoir + plus, composition = plus;
  return {
    devoir, composition, blanc: 0,
    // Une moyenne annuelle mêle devoirs et compositions à parts égales.
    annuelle: (devoir + composition) / 2,
    reference: blancSurCompo === null ? 'composition' : 'blanc',
  };
};

/** Les notes d'un élève, ramenées à l'échelle de l'examen. */
const versEchelle = (e: EleveObserve, x: ParametresEcole['echelle']): EleveObserve => ({
  ...e,
  matieres: e.matieres.map(m => ({
    ...m,
    observations: m.observations.map(o => ({ ...o, valeur: Math.min(20, Math.max(0, o.valeur + x[o.type])) })),
    anterieures: m.anterieures.map(v => Math.min(20, Math.max(0, v + x.annuelle))),
  })),
});

/** Dispersion d'un élève : somme des écarts réduits au carré et degrés de liberté. */
const dispersionEleve = (e: EleveObserve, bruit: Record<TypeNote, number>) => {
  let ss = 0, ddl = 0;
  for (const m of e.matieres) {
    const r = resumer(m.observations, bruit);
    if (!r || r.n < 2) continue;
    for (const o of m.observations) ss += (o.valeur - r.moyenne) ** 2 / bruit[o.type];
    ddl += r.n - 1;
  }
  return { ss, ddl };
};

/**
 * Régularité de chaque élève, en bayésien empirique : sa dispersion propre
 * (rapportée à celle de toute l'école) est ramenée vers 1, d'autant plus
 * qu'il a peu de notes. La force du rappel vient de l'école elle-même : de
 * combien les élèves diffèrent VRAIMENT, une fois retiré le hasard des notes.
 */
const mesurerRegularite = (eleves: EleveObserve[], bruit: Record<TypeNote, number>): Map<string, number> => {
  const d = eleves.map(e => ({ id: e.id, ...dispersionEleve(e, bruit) })).filter(x => x.ddl >= 2);
  const sortie = new Map<string, number>();
  if (d.length < 10) return sortie;
  const commun = d.reduce((s, x) => s + x.ss, 0) / d.reduce((s, x) => s + x.ddl, 0);
  if (!(commun > 0)) return sortie;
  const f = d.map(x => x.ss / x.ddl / commun);
  const mu = moyenne(f);
  const dispersion = f.reduce((s, v) => s + (v - mu) ** 2, 0) / (f.length - 1);
  // Variance réelle des régularités = dispersion observée − hasard (≈ 2 / ddl).
  const tau2 = dispersion - moyenne(d.map(x => 2 / x.ddl));
  if (!(tau2 > 0)) return sortie;
  // Loi a priori inverse-khi² de moyenne 1 et de variance tau2 : nu0 = 4 + 2 / tau2.
  const nu0 = 4 + 2 / tau2;
  d.forEach((x, i) => {
    const v = (nu0 - 2 + x.ddl * f[i]) / (nu0 + x.ddl - 2);
    sortie.set(x.id, Math.min(4, Math.max(0.25, v)));
  });
  return sortie;
};

export const estimerParametres = (bruts: EleveObserve[]): ParametresEcole => {
  const echelle = mesurerEchelle(bruts);
  const eleves = bruts.map(e => versEchelle(e, echelle));
  const bruit = mesurerBruit(eleves);
  return {
    bruit,
    aPriori: mesurerAPriori(eleves, bruit),
    variancePente: mesurerVariancePente(eleves, bruit),
    formeDuJour: mesurerFormeDuJour(eleves, bruit),
    echelle,
    regularite: mesurerRegularite(eleves, bruit),
  };
};

/** Les paramètres de l'école, à la dispersion de cet élève. */
const pourEleve = (p: ParametresEcole, id: string): { p: ParametresEcole; regularite: number } => {
  const f = p.regularite.get(id) ?? 1;
  if (f === 1) return { p, regularite: 1 };
  return {
    p: { ...p, bruit: { devoir: p.bruit.devoir * f, composition: p.bruit.composition * f, blanc: p.bruit.blanc * f }, formeDuJour: p.formeDuJour * f },
    regularite: f,
  };
};

export interface NiveauMatiere {
  cle: string;
  nom: string;
  coefficient: number;
  /** Niveau estimé (sur 20) et sa variance. */
  moyenne: number;
  variance: number;
  nbNotes: number;
}

/** Couche 1 pour une matière d'un élève : normale-normale, pente contractée, années passées. */
export const niveauMatiere = (classId: string, m: MatiereObservee, p: ParametresEcole, r: ReglagesPrevision): NiveauMatiere => {
  const prior = p.aPriori.get(cleAPriori(classId, m.cle)) ?? p.aPriori.get(cleAPriori('*', m.cle));
  const res = resumer(m.observations, p.bruit);
  let mu: number, v: number;
  if (prior && res) {
    const prec = 1 / prior.variance + 1 / res.variance;
    mu = (prior.moyenne / prior.variance + res.moyenne / res.variance) / prec;
    v = 1 / prec;
  } else if (res) { mu = res.moyenne; v = res.variance; }
  else if (prior) { mu = prior.moyenne; v = prior.variance; }
  else { mu = 10; v = 25; }

  // Tendance : le niveau à la dernière note, la pente ramenée vers zéro selon sa précision.
  const pente = p.variancePente > 0 ? penteBrute(m.observations, p.bruit) : null;
  if (pente) {
    const k = p.variancePente / (p.variancePente + pente.variance);
    const tFin = Math.max(...m.observations.map(o => o.t));
    const decalage = tFin - pente.tMoyen;
    mu += k * pente.pente * decalage;
    v += decalage ** 2 * k * pente.variance;
  }

  // Années passées (fournies seulement) : la plus récente compte double.
  if (m.anterieures.length && r.poidsAnterieur > 0) {
    const poids = m.anterieures.map((_, i) => (i === 0 ? 2 : 1));
    const passe = m.anterieures.reduce((s, x, i) => s + x * poids[i], 0) / poids.reduce((s, x) => s + x, 0);
    const w = res ? r.poidsAnterieur : 1 - r.poidsAnterieur;
    const vPasse = prior?.variance ?? v;
    mu = (1 - w) * mu + w * passe;
    v = (1 - w) ** 2 * v + w ** 2 * vPasse;
  }
  return { cle: m.cle, nom: m.nom, coefficient: m.coefficient, moyenne: Math.min(20, Math.max(0, mu)), variance: v, nbNotes: m.observations.length };
};

// ─── Couche 3 : simulation ──────────────────────────────────────────────────

/** Graine fixe tirée de l'identifiant de l'élève. */
export const graine = (id: string): number => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

/** Générateur pseudo-aléatoire reproductible (mulberry32) et tirages normaux. */
const tireur = (seed: number) => {
  let a = seed >>> 0;
  const u = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => {
    const u1 = Math.max(u(), 1e-12);
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u());
  };
};

/**
 * Moyennes d'examen simulées. `bonus` ajoute des points au niveau d'une
 * matière — sur les mêmes tirages, pour isoler l'effet de cette matière.
 */
export const simuler = (niveaux: NiveauMatiere[], p: ParametresEcole, seed: number, n: number, bonus?: { cle: string; points: number }): Float64Array => {
  const z = tireur(seed);
  const sortie = new Float64Array(n);
  const total = niveaux.reduce((s, m) => s + m.coefficient, 0);
  if (!total) return sortie;
  const sdForme = Math.sqrt(p.formeDuJour);
  const sdEpreuve = Math.sqrt(p.bruit.composition);
  for (let k = 0; k < n; k++) {
    const forme = sdForme * z();
    let somme = 0;
    for (const m of niveaux) {
      const niveau = m.moyenne + (bonus?.cle === m.cle ? bonus.points : 0) + Math.sqrt(m.variance) * z();
      const note = niveau + forme + sdEpreuve * z();
      somme += m.coefficient * Math.min(20, Math.max(0, note));
    }
    sortie[k] = somme / total;
  }
  return sortie;
};

/** Ajustement appris des résultats officiels (couche 4) : écart école/examen et dispersion. */
export interface AjustementPrevision { decalage: number; echelle: number }

const ajuster = (x: Float64Array, a?: AjustementPrevision): Float64Array => {
  if (!a || (a.decalage === 0 && a.echelle === 1) || !x.length) return x;
  let mu = 0;
  for (const v of x) mu += v;
  mu /= x.length;
  for (let i = 0; i < x.length; i++) x[i] = Math.min(20, Math.max(0, mu + a.echelle * (x[i] - mu) + a.decalage));
  return x;
};

const part = (x: Float64Array, f: (v: number) => boolean) => { let c = 0; for (const v of x) if (f(v)) c++; return x.length ? c / x.length : 0; };
const quantile = (trie: Float64Array, q: number) => trie[Math.min(trie.length - 1, Math.max(0, Math.floor(q * (trie.length - 1))))];

// ─── Ce qu'on montre ────────────────────────────────────────────────────────

export type NiveauRisque = 'danger' | 'surveiller' | 'bonne';
export const LIBELLE_RISQUE: Record<NiveauRisque, string> = { danger: 'En danger', surveiller: 'À surveiller', bonne: 'En bonne voie' };

export const niveauRisque = (p: number, r: ReglagesPrevision): NiveauRisque =>
  p < r.seuilDanger ? 'danger' : p > r.seuilBonneVoie ? 'bonne' : 'surveiller';

/** Garde-fou : moins de 2 notes dans plus de la moitié des disciplines → pas de pourcentage. */
export const assezDeNotes = (matieres: MatiereObservee[]): boolean =>
  matieres.length > 0 && matieres.filter(m => m.observations.length < 2).length <= matieres.length / 2;

export interface Renfort {
  cle: string;
  nom: string;
  coefficient: number;
  moyenne: number;
  pAvant: number;
  pApres: number;
}

export interface PrevisionEleve {
  id: string;
  classId: string;
  suffisant: boolean;
  pAdmis: number;
  pSecondTour: number | null;
  moyenneAttendue: number;
  /** Fourchette à 80 % de la moyenne d'examen. */
  intervalle: [number, number];
  mention: string | null;
  niveau: NiveauRisque | null;
  matieres: NiveauMatiere[];
  /** Matières classées par ce que +2 points rapporteraient. */
  renforts: Renfort[];
  /** Sur quoi repose l'estimation. */
  base: { nbNotes: number; nbMatieres: number; anneesFournies: number; avecBlanc: boolean };
  /** Chances calculées sans la dernière période notée (évolution). */
  pPrecedente: number | null;
  /** Moyenne et écart-type des examens simulés AVANT ajustement : ce que la calibration réutilise. */
  brut: { moyenne: number; ecart: number };
  /** Dispersion propre de l'élève rapportée à celle de l'école (1 = habituelle). */
  regularite: number;
}

export const SIMULATIONS = 10_000;
/** Les comparaisons (+2 points, période précédente) tournent sur les 2 000 premiers tirages. */
export const SIMULATIONS_COMPARAISON = 2_000;
export const BONUS_RENFORT = 2;

export const preverEleve = (
  brut0: EleveObserve, ecole: ParametresEcole, r: ReglagesPrevision,
  o: { mentions: boolean; anneesFournies: number; ajustement?: AjustementPrevision },
): PrevisionEleve => {
  const e = versEchelle(brut0, ecole.echelle);
  const { p, regularite } = pourEleve(ecole, e.id);
  const matieres = e.matieres.filter(m => m.coefficient > 0).map(m => niveauMatiere(e.classId, m, p, r));
  const seed = graine(e.id);
  const brutes = simuler(matieres, p, seed, SIMULATIONS);
  let mBrut = 0;
  for (const v of brutes) mBrut += v;
  mBrut /= brutes.length || 1;
  let vBrut = 0;
  for (const v of brutes) vBrut += (v - mBrut) ** 2;
  const brut = { moyenne: mBrut, ecart: Math.sqrt(vBrut / Math.max(1, brutes.length - 1)) };
  const sims = ajuster(brutes, o.ajustement);
  const simulerAjuste = (niveaux: NiveauMatiere[], bonus?: { cle: string; points: number }) =>
    ajuster(simuler(niveaux, p, seed, SIMULATIONS_COMPARAISON, bonus), o.ajustement);
  const trie = Float64Array.from(sims).sort();
  const pAdmis = part(sims, v => v >= r.seuilAdmission);
  const moyenneAttendue = sims.reduce((s, v) => s + v, 0) / (sims.length || 1);

  // Mention probable : la plus fréquente parmi les examens simulés.
  let mention: string | null = null;
  if (o.mentions) {
    const compte = new Map<string, number>();
    for (const v of sims) { const m = computeBacMention(v); compte.set(m, (compte.get(m) ?? 0) + 1); }
    mention = [...compte.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }

  // Matières à renforcer : mêmes tirages, +2 points dans une seule matière.
  const base = part(simulerAjuste(matieres), v => v >= r.seuilAdmission);
  const renforts = matieres.map(m => ({
    cle: m.cle, nom: m.nom, coefficient: m.coefficient, moyenne: m.moyenne, pAvant: base,
    pApres: part(simulerAjuste(matieres, { cle: m.cle, points: BONUS_RENFORT }), v => v >= r.seuilAdmission),
  })).sort((a, b) => (b.pApres - b.pAvant) - (a.pApres - a.pAvant) || b.coefficient - a.coefficient);

  // Évolution : la même estimation sans la dernière période notée.
  const ts = e.matieres.flatMap(m => m.observations.map(x => Math.floor(x.t)));
  const derniere = ts.length ? Math.max(...ts) : null;
  let pPrecedente: number | null = null;
  if (derniere !== null && ts.some(t => t < derniere)) {
    const avant = e.matieres.map(m => ({ ...m, observations: m.observations.filter(x => Math.floor(x.t) < derniere) }));
    if (assezDeNotes(avant)) {
      const niveauxAvant = avant.filter(m => m.coefficient > 0).map(m => niveauMatiere(e.classId, m, p, r));
      pPrecedente = part(simulerAjuste(niveauxAvant), v => v >= r.seuilAdmission);
    }
  }

  const suffisant = assezDeNotes(e.matieres);
  return {
    id: e.id, classId: e.classId, suffisant,
    pAdmis,
    pSecondTour: r.seuilSecondTour === null ? null : part(sims, v => v >= r.seuilSecondTour! && v < r.seuilAdmission),
    moyenneAttendue,
    intervalle: [quantile(trie, 0.1), quantile(trie, 0.9)],
    mention,
    niveau: suffisant ? niveauRisque(pAdmis, r) : null,
    matieres, renforts,
    base: {
      nbNotes: e.matieres.reduce((s, m) => s + m.observations.length, 0),
      nbMatieres: e.matieres.length,
      anneesFournies: o.anneesFournies,
      avecBlanc: e.matieres.some(m => m.observations.some(x => x.type === 'blanc')),
    },
    pPrecedente,
    brut,
    regularite,
  };
};

/**
 * Moyenne et écart-type des examens simulés d'un élève, avant tout
 * ajustement, sur 2 000 tirages : de quoi viser le repère national sans
 * refaire tout le calcul.
 */
export const distributionBrute = (brut0: EleveObserve, ecole: ParametresEcole, r: ReglagesPrevision): { moyenne: number; ecart: number } => {
  const e = versEchelle(brut0, ecole.echelle);
  const { p } = pourEleve(ecole, e.id);
  const x = simuler(e.matieres.filter(m => m.coefficient > 0).map(m => niveauMatiere(e.classId, m, p, r)), p, graine(e.id), SIMULATIONS_COMPARAISON);
  const mu = x.reduce((s, v) => s + v, 0) / (x.length || 1);
  const v = x.reduce((s, y) => s + (y - mu) ** 2, 0) / Math.max(1, x.length - 1);
  return { moyenne: mu, ecart: Math.sqrt(v) };
};

/** Fonction de répartition de la loi normale (Abramowitz et Stegun 26.2.17). */
const phi = (z: number): number => {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp(-z * z / 2);
  const q = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - q : q;
};

/** Taux d'admis d'un groupe pour un décalage donné (lois normales). */
export const tauxPourDecalage = (dists: { moyenne: number; ecart: number }[], seuil: number, decalage: number): number =>
  dists.length ? dists.reduce((s, d) => s + phi((d.moyenne + decalage - seuil) / Math.max(0.05, d.ecart)), 0) / dists.length : 0;

/** Le décalage (en points, entre −8 et +8) qui donne au groupe le taux visé. */
export const decalagePourTaux = (dists: { moyenne: number; ecart: number }[], seuil: number, vise: number): number => {
  if (!dists.length) return 0;
  let bas = -8, haut = 8;
  for (let i = 0; i < 50; i++) {
    const milieu = (bas + haut) / 2;
    if (tauxPourDecalage(dists, seuil, milieu) < vise) bas = milieu; else haut = milieu;
  }
  return (bas + haut) / 2;
};

// ─── Classe et session ──────────────────────────────────────────────────────

export interface TauxAttendu {
  effectif: number;
  /** Nombre d'admis attendu (somme des probabilités) et fourchette à 80 %. */
  admisAttendus: number;
  fourchette: [number, number];
  taux: number;
}

/** Taux de réussite attendu : la SOMME des probabilités, pas le nombre d'élèves au-dessus de 50 %. */
export const tauxAttendu = (previsions: PrevisionEleve[]): TauxAttendu => {
  const ok = previsions.filter(x => x.suffisant);
  const somme = ok.reduce((s, x) => s + x.pAdmis, 0);
  const ecart = Math.sqrt(ok.reduce((s, x) => s + x.pAdmis * (1 - x.pAdmis), 0));
  const bas = Math.max(0, Math.floor(somme - 1.2816 * ecart));
  const haut = Math.min(ok.length, Math.ceil(somme + 1.2816 * ecart));
  return { effectif: ok.length, admisAttendus: somme, fourchette: [bas, haut], taux: ok.length ? somme / ok.length : 0 };
};

export interface DisciplineEnDanger {
  classId: string;
  cle: string;
  nom: string;
  coefficient: number;
  moyenneClasse: number;
  partSous10: number;
  /** Élèves de plus au-dessus du seuil si la classe gagnait 2 points dans cette discipline. */
  impact: number;
  signalee: boolean;
}

export const disciplinesDeLaClasse = (previsions: PrevisionEleve[], r: ReglagesPrevision): DisciplineEnDanger[] => {
  const groupes = new Map<string, PrevisionEleve[]>();
  for (const x of previsions.filter(v => v.suffisant)) { const g = groupes.get(x.classId) ?? []; g.push(x); groupes.set(x.classId, g); }
  const sortie: DisciplineEnDanger[] = [];
  for (const [classId, eleves] of groupes) {
    const cles = new Map<string, { nom: string; coefficient: number }>();
    for (const e of eleves) for (const m of e.matieres) if (!cles.has(m.cle)) cles.set(m.cle, { nom: m.nom, coefficient: m.coefficient });
    for (const [cle, { nom, coefficient }] of cles) {
      const niveaux = eleves.flatMap(e => e.matieres.filter(m => m.cle === cle).map(m => m.moyenne));
      if (!niveaux.length) continue;
      const partSous10 = niveaux.filter(v => v < 10).length / niveaux.length;
      const impact = eleves.reduce((s, e) => { const x = e.renforts.find(y => y.cle === cle); return s + (x ? x.pApres - x.pAvant : 0); }, 0);
      sortie.push({ classId, cle, nom, coefficient, moyenneClasse: moyenne(niveaux), partSous10, impact, signalee: partSous10 > r.partFaibleSignalee });
    }
  }
  return sortie.sort((a, b) => Number(b.signalee) - Number(a.signalee) || b.impact - a.impact);
};
