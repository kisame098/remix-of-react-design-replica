import { computeBacMention } from '@/lib/bacMention';

// ═══════════════════════════════════════════════════════════════════════════
// RÉSULTATS OFFICIELS (cahier des charges §6) — ce que l'école saisit après
// l'examen, ce qu'on en tire (taux, comparaison avec la prévision), et
// l'apprentissage des prévisions suivantes (§5.2, couche 4).
// Fonctions pures ; colonne exam_candidats.resultat (docs/sql/examens_resultats.sql).
// ═══════════════════════════════════════════════════════════════════════════

export type StatutResultat = 'admis_1' | 'admis_2' | 'ajourne' | 'absent';

export const STATUTS: StatutResultat[] = ['admis_1', 'admis_2', 'ajourne', 'absent'];
export const LIBELLE_STATUT: Record<StatutResultat, string> = {
  admis_1: 'Admis au 1er tour',
  admis_2: 'Admis au 2nd tour',
  ajourne: 'Ajourné',
  absent: 'Absent',
};

/** La prévision au moment de la saisie : ce qu'on comparera au résultat. */
export interface PrevisionFigee {
  pAdmis: number;
  /** Moyenne d'examen attendue et son écart-type. */
  moyenne: number;
  ecart: number;
}

export interface ResultatCandidat {
  statut: StatutResultat;
  moyenne?: number;
  mention?: string;
  prevision?: PrevisionFigee;
  saisiLe?: string;
  saisiPar?: string;
}

export const estAdmis = (s: StatutResultat) => s === 'admis_1' || s === 'admis_2';

const nombre = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined);

export const lireResultat = (v: unknown): ResultatCandidat | undefined => {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  if (!STATUTS.includes(o.statut as StatutResultat)) return undefined;
  const p = o.prevision as Record<string, unknown> | undefined;
  const prevision = p && nombre(p.pAdmis, 0, 1) !== undefined && nombre(p.moyenne, 0, 20) !== undefined && nombre(p.ecart, 0, 20) !== undefined
    ? { pAdmis: p.pAdmis as number, moyenne: p.moyenne as number, ecart: p.ecart as number } : undefined;
  return {
    statut: o.statut as StatutResultat,
    moyenne: nombre(o.moyenne, 0, 20),
    mention: typeof o.mention === 'string' && o.mention ? o.mention : undefined,
    prevision,
    saisiLe: typeof o.saisiLe === 'string' ? o.saisiLe : undefined,
    saisiPar: typeof o.saisiPar === 'string' ? o.saisiPar : undefined,
  };
};

/** Mention du Bac déduite de la moyenne (bacMention.ts) ; aucune pour un ajourné ou au BFEM. */
export const mentionDeduite = (r: Pick<ResultatCandidat, 'statut' | 'moyenne'>, bac: boolean): string | undefined =>
  bac && r.moyenne !== undefined && estAdmis(r.statut) && r.moyenne >= 10 ? computeBacMention(r.moyenne) : undefined;

// ─── Bilan ──────────────────────────────────────────────────────────────────

export interface Bilan {
  candidats: number;
  saisis: number;
  presents: number;
  admis1: number;
  admis2: number;
  ajournes: number;
  absents: number;
  /** Admis / présents. */
  taux: number | null;
  /** Admis attendus d'après les prévisions figées des présents, et leur nombre. */
  prevus: number | null;
}

export const bilan = (resultats: (ResultatCandidat | undefined)[]): Bilan => {
  const saisis = resultats.filter((r): r is ResultatCandidat => !!r);
  const n = (s: StatutResultat) => saisis.filter(r => r.statut === s).length;
  const presents = saisis.filter(r => r.statut !== 'absent');
  const admis = presents.filter(r => estAdmis(r.statut)).length;
  const avecPrevision = presents.filter(r => r.prevision);
  return {
    candidats: resultats.length, saisis: saisis.length, presents: presents.length,
    admis1: n('admis_1'), admis2: n('admis_2'), ajournes: n('ajourne'), absents: n('absent'),
    taux: presents.length ? admis / presents.length : null,
    prevus: avecPrevision.length ? avecPrevision.reduce((s, r) => s + r.prevision!.pAdmis, 0) : null,
  };
};

// ─── Fiabilité de la prévision ──────────────────────────────────────────────

export interface Fiabilite {
  n: number;
  /** Score de Brier : écart moyen (au carré) entre chance annoncée et résultat. Plus bas = mieux. */
  brier: number;
  /** Le même score pour la règle naïve « moyenne attendue ≥ seuil = admis ». */
  brierNaif: number;
  /** Par tranche de chances annoncées : part réellement admise. */
  tranches: { de: number; a: number; n: number; annonce: number; reel: number }[];
}

export const fiabilite = (resultats: (ResultatCandidat | undefined)[], seuil: number): Fiabilite | null => {
  const points = resultats.filter((r): r is ResultatCandidat & { prevision: PrevisionFigee } => !!r?.prevision && r.statut !== 'absent');
  if (!points.length) return null;
  const y = (r: ResultatCandidat) => (estAdmis(r.statut) ? 1 : 0);
  const brier = points.reduce((s, r) => s + (r.prevision.pAdmis - y(r)) ** 2, 0) / points.length;
  const brierNaif = points.reduce((s, r) => s + ((r.prevision.moyenne >= seuil ? 1 : 0) - y(r)) ** 2, 0) / points.length;
  const bornes: [number, number][] = [[0, 0.4], [0.4, 0.7], [0.7, 1.0001]];
  const tranches = bornes.map(([de, a]) => {
    const t = points.filter(r => r.prevision.pAdmis >= de && r.prevision.pAdmis < a);
    return {
      de, a: Math.min(a, 1), n: t.length,
      annonce: t.length ? t.reduce((s, r) => s + r.prevision.pAdmis, 0) / t.length : 0,
      reel: t.length ? t.filter(r => estAdmis(r.statut)).length / t.length : 0,
    };
  });
  return { n: points.length, brier, brierNaif, tranches };
};

// ─── Apprendre des résultats (couche 4) ─────────────────────────────────────

export interface Calibration {
  /** Écart école/examen : points ajoutés à la moyenne attendue. */
  decalage: number;
  /** Multiplie la dispersion des examens simulés (forme du jour, aléas). */
  echelle: number;
  /** Nombre de résultats qui ont servi. */
  n: number;
}

/** Fonction de répartition de la loi normale (approximation d'Abramowitz-Stegun, erreur < 1e-7). */
const phi = (x: number): number => {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp(-x * x / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - p : p;
};

/** Il faut au moins 20 résultats, dont 3 admis et 3 non admis, pour ajuster. */
export const MINIMUM_CALIBRATION = 20;

/**
 * L'écart école/examen et l'échelle de dispersion qui rendent les résultats
 * observés les plus vraisemblables (recherche sur une grille). La moyenne
 * obtenue, quand l'école l'a saisie, compte aussi.
 */
export const calibrer = (resultats: ResultatCandidat[], seuil: number): Calibration | null => {
  const points = resultats.filter((r): r is ResultatCandidat & { prevision: PrevisionFigee } => !!r.prevision && r.statut !== 'absent' && r.prevision.ecart > 0);
  const admis = points.filter(r => estAdmis(r.statut)).length;
  if (points.length < MINIMUM_CALIBRATION || admis < 3 || points.length - admis < 3) return null;
  let meilleur = { decalage: 0, echelle: 1, ll: -Infinity };
  for (let d = -40; d <= 40; d++) {
    const decalage = d / 10;
    for (let e = 5; e <= 30; e++) {
      const echelle = e / 10;
      let ll = 0;
      for (const r of points) {
        const sd = r.prevision.ecart * echelle;
        const mu = r.prevision.moyenne + decalage;
        const p = Math.min(1 - 1e-9, Math.max(1e-9, 1 - phi((seuil - mu) / sd)));
        ll += Math.log(estAdmis(r.statut) ? p : 1 - p);
        if (r.moyenne !== undefined) ll += -Math.log(sd) - ((r.moyenne - mu) ** 2) / (2 * sd * sd);
      }
      if (ll > meilleur.ll) meilleur = { decalage, echelle, ll };
    }
  }
  return { decalage: meilleur.decalage, echelle: meilleur.echelle, n: points.length };
};

// ─── Coller une liste ───────────────────────────────────────────────────────

export interface CandidatListe { id: string; nom: string; numeroTable?: string; matricule?: string }
export interface LigneLue { ligne: string; candidatId?: string; statut?: StatutResultat; moyenne?: number; mention?: string }

const normal = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const MOTS: [RegExp, StatutResultat][] = [
  [/\babsent/, 'absent'],
  [/\bajourn|\brefus|\bechou/, 'ajourne'],
  [/(2nd|second|2e|deuxieme)\s*(tour|groupe)/, 'admis_2'],
  [/\badmis|\breussi|\bpassable|\bassez bien|\bbien\b|\btres bien/, 'admis_1'],
];
const MENTIONS: [RegExp, string][] = [[/tres bien/, 'Très Bien'], [/assez bien/, 'Assez Bien'], [/\bbien\b/, 'Bien'], [/passable/, 'Passable']];

/**
 * Une liste collée (relevé de l'Office du Bac, tableur) : chaque ligne est
 * reliée à un candidat par son numéro de table, son matricule ou son nom ;
 * on y lit le résultat, la mention et la moyenne.
 */
export const lireListe = (texte: string, candidats: CandidatListe[]): LigneLue[] =>
  texte.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(ligne => {
    const n = normal(ligne);
    const jetons = new Set(n.split(/[\s;,\t|]+/));
    const c = candidats.find(x => x.numeroTable && jetons.has(normal(x.numeroTable)))
      ?? candidats.find(x => x.matricule && jetons.has(normal(x.matricule)))
      ?? candidats.find(x => x.nom && n.includes(normal(x.nom)));
    const statut = MOTS.find(([re]) => re.test(n))?.[1];
    const mention = statut && estAdmis(statut) ? MENTIONS.find(([re]) => re.test(n))?.[1] : undefined;
    // Moyenne : un nombre à virgule entre 0 et 20 (un entier se confondrait avec un numéro).
    const nombres = [...n.matchAll(/(?<![\d.,])(\d{1,2}(?:[.,]\d{1,2})?)(?![\d.,])/g)].map(m => Number(m[1].replace(',', '.'))).filter(x => x >= 0 && x <= 20);
    const decimal = nombres.find(x => !Number.isInteger(x));
    return { ligne, candidatId: c?.id, statut, mention, moyenne: decimal };
  });
