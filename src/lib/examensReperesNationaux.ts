import type { TypeExamen } from '@/lib/examens';

// ═══════════════════════════════════════════════════════════════════════════
// REPÈRES NATIONAUX — taux de réussite au Bac et au BFEM (Sénégal), résultats
// définitifs (après le second tour), candidats présents.
//
// Sources (relevées le 6 décembre 2026) :
//   - MESRI, « Résultats du baccalauréat 2024 » (août 2024) et « 2025 »
//     (octobre 2025) : taux 2020-2025 et taux par série 2024 et 2025.
//   - Bac 2015, 2017, 2018 : ANSD (SES, chapitre Éducation) ; 2016 : Seneweb ;
//     2019 : Office du Bac (via Seneweb) ; 2026 : ministère de l'Éducation
//     nationale (RTS, Le Soleil — un autre chiffre circule : 55,02 %).
//   - BFEM 2016-2018 : COSYDEP ; 2019-2020 : presse (Tambacounda.info,
//     COSYDEP) ; 2021-2022 : ministère de l'Éducation nationale ; 2023-2026 :
//     DEXCO (via Le Soleil, Leral).
// À compléter chaque année. Une école peut couper ce repère (Réglages).
// ═══════════════════════════════════════════════════════════════════════════

export const TAUX_NATIONAL: Record<TypeExamen, Record<number, number>> = {
  bac: {
    2015: 0.3676, 2016: 0.366, 2017: 0.316, 2018: 0.352, 2019: 0.3765,
    2020: 0.484, 2021: 0.4533, 2022: 0.5199, 2023: 0.5161, 2024: 0.505, 2025: 0.4762, 2026: 0.545,
  },
  bfem: {
    2016: 0.5185, 2017: 0.5674, 2018: 0.5211, 2019: 0.5171, 2020: 0.7451,
    2021: 0.6796, 2022: 0.7038, 2023: 0.763, 2024: 0.7394, 2025: 0.789, 2026: 0.8305,
  },
};

/**
 * Taux du Bac par série (MESRI). L-AR 2024 : 41,04 % d'après le tableau
 * (2 108 admis / 5 137 présents), le graphique du même document affichant
 * 55,79 %. « L1 » du document 2025 est la série L'1.
 */
export const TAUX_SERIE_BAC: Record<string, Record<number, number>> = {
  "L1B": { 2024: 1, 2025: 0.9167 },
  "S1": { 2024: 0.9842, 2025: 0.9758 },
  "L1A": { 2024: 0.95, 2025: 1 },
  "S3": { 2024: 0.898, 2025: 0.7813 },
  "S1A": { 2024: 0.8571, 2025: 1 },
  "S4": { 2024: 0.8197, 2025: 0.5658 },
  "T1": { 2024: 0.775, 2025: 0.5473 },
  "STEG": { 2024: 0.7568, 2025: 0.7156 },
  "S2A": { 2024: 0.7192, 2025: 0.7405 },
  "F6": { 2024: 0.6818, 2025: 1 },
  "S5": { 2024: 0.6667, 2025: 0.5 },
  "S2": { 2024: 0.6394, 2025: 0.5955 },
  "T2": { 2024: 0.6034, 2025: 0.678 },
  "STIDD": { 2024: 0.5992, 2025: 0.5392 },
  "LA": { 2024: 0.5743, 2025: 0.7145 },
  "L-AR": { 2024: 0.4104, 2025: 0.4881 },
  "L2": { 2024: 0.4749, 2025: 0.4693 },
  "L'1": { 2024: 0.4455, 2025: 0.3801 },
};

/** « s2 », « S 2 », « L’1 », « L1 » (= L'1), « LAR » → la clé du tableau. */
export const normaliserSerie = (s?: string | null): string | null => {
  if (!s) return null;
  let k = s.toUpperCase().replace(/\s+/g, '').replace(/[’`´]/g, "'").replace(/^S[ÉE]RIE/, '');
  if (k === 'L1' || k === "L'1") k = "L'1";
  if (k === 'LAR') k = 'L-AR';
  return TAUX_SERIE_BAC[k] ? k : null;
};

const logit = (p: number) => Math.log(p / (1 - p));
const logistique = (x: number) => 1 / (1 + Math.exp(-x));
const borner = (p: number) => Math.min(0.99, Math.max(0.01, p));
const moyenneDes = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

/** Les années les plus récentes d'une table (au plus `n`). */
const recentes = (t: Record<number, number>, n: number) =>
  Object.entries(t).map(([a, v]) => [Number(a), v] as const).sort((a, b) => b[0] - a[0]).slice(0, n);

export interface RepereNational {
  /** Taux de référence retenu (0 à 1). */
  taux: number;
  /** Ce qu'il représente, pour l'écran. */
  libelle: string;
}

/**
 * Le repère d'un groupe de candidats : le niveau national des trois dernières
 * sessions, décalé de l'écart propre à la série (mesuré en 2024-2025, sur
 * l'échelle logit : une série deux fois « plus facile » l'est autant quand le
 * niveau national bouge).
 */
export const repereNational = (type: TypeExamen, serie?: string | null): RepereNational => {
  const trois = recentes(TAUX_NATIONAL[type], 3);
  const niveau = moyenneDes(trois.map(x => x[1]));
  const annees = `${trois[trois.length - 1][0]}-${trois[0][0]}`;
  const k = type === 'bac' ? normaliserSerie(serie) : null;
  if (!k) return { taux: niveau, libelle: `taux national ${annees}` };
  const s = TAUX_SERIE_BAC[k];
  const anneesSerie = Object.keys(s).map(Number);
  const tauxSerie = moyenneDes(Object.values(s).map(borner));
  const nationalMemesAnnees = moyenneDes(anneesSerie.map(a => TAUX_NATIONAL.bac[a]));
  const taux = logistique(logit(borner(niveau)) + logit(tauxSerie) - logit(nationalMemesAnnees));
  return { taux, libelle: `série ${k}, d'après les sessions ${annees}` };
};

/**
 * Le taux visé pour un groupe : un mélange, sur l'échelle logit, de ce que
 * disent les notes de l'école et du repère national. `poids` = part du repère.
 */
export const tauxVise = (tauxEcole: number, repere: number, poids: number): number =>
  logistique((1 - poids) * logit(borner(tauxEcole)) + poids * logit(borner(repere)));
