// ════════════════════════════════════════════════════════════════════════════
// PACK EXAMEN BLANC — vendu À LA CARTE : l'école ne paie que ce qu'elle coche.
//
// Les professeurs de l'école savent déjà créer et corriger des épreuves : la
// correction est donc une option séparée, jamais comprise d'office.
//
// Les prix sont des tarifs de lancement, à ajuster ICI et nulle part ailleurs.
// ════════════════════════════════════════════════════════════════════════════

export type UnitePack = 'niveau' | 'eleve' | 'copie' | 'forfait';

export type IdOption = 'sujets' | 'corriges' | 'rapport' | 'impression' | 'correction' | 'notes' | 'surveillance';

export interface OptionPack {
  id: IdOption;
  nom: string;
  detail: string;
  prix: number;
  unite: UnitePack;
}

export const MATIERES_MAX = 8;

export const OPTIONS_PACK: OptionPack[] = [
  { id: 'sujets', nom: 'Sujets nouveaux', detail: `Jusqu'à ${MATIERES_MAX} matières, livrés le jour J`, prix: 30_000, unite: 'niveau' },
  { id: 'corriges', nom: 'Corrigés et barèmes', detail: 'Pour que vos professeurs corrigent vite et tous pareil', prix: 10_000, unite: 'niveau' },
  { id: 'rapport', nom: 'Rapport de résultats', detail: 'Classement, statistiques et matières à renforcer', prix: 10_000, unite: 'niveau' },
  { id: 'impression', nom: 'Impression et livraison', detail: 'Les sujets imprimés, triés et apportés à l\'école', prix: 1_000, unite: 'eleve' },
  { id: 'correction', nom: 'Correction des copies', detail: 'Si vos professeurs ne sont pas disponibles', prix: 300, unite: 'copie' },
  { id: 'notes', nom: 'Saisie des notes', detail: 'Offerte avec le pack : toutes les notes entrées dans SenClass', prix: 0, unite: 'forfait' },
  { id: 'surveillance', nom: 'Organisation sur place', detail: '2 personnes pendant 2 jours', prix: 60_000, unite: 'forfait' },
];

export const OPTIONS_PAR_DEFAUT: IdOption[] = ['sujets', 'corriges'];

export const LIBELLE_UNITE: Record<UnitePack, string> = {
  niveau: 'par niveau ou série',
  eleve: 'par élève',
  copie: 'par copie',
  forfait: 'au total',
};

export interface TailleExamen {
  /** Niveaux ou séries : la 3e, la Terminale L, la Terminale S… chacun a ses sujets. */
  niveaux: number;
  eleves: number;
  matieres: number;
}

/** Ramène une saisie (vide, négative, à virgule) à un entier entre min et max. */
export const borner = (valeur: number, min: number, max: number): number =>
  Number.isFinite(valeur) ? Math.min(max, Math.max(min, Math.floor(valeur))) : min;

export const prixOption = (option: OptionPack, t: TailleExamen): number => {
  const quantite = { niveau: t.niveaux, eleve: t.eleves, copie: t.eleves * t.matieres, forfait: 1 }[option.unite];
  return option.prix * quantite;
};

export const totalPack = (choix: readonly IdOption[], t: TailleExamen): number =>
  OPTIONS_PACK.filter(o => choix.includes(o.id)).reduce((somme, o) => somme + prixOption(o, t), 0);

export const formaterFcfa = (montant: number): string =>
  `${montant.toLocaleString('fr-FR').replace(/\s/g, ' ')} FCFA`;

/** Une option à 0 F est offerte : on l'écrit, plutôt que « 0 FCFA ». */
export const afficherPrix = (montant: number): string => (montant === 0 ? 'Gratuit' : formaterFcfa(montant));

/** Message WhatsApp déjà rédigé : l'équipe reçoit la demande complète. */
export const messageDevis = (choix: readonly IdOption[], t: TailleExamen, ecole?: string | null): string => [
  'Bonjour, je souhaite un devis pour le Pack Examen blanc.',
  ...(ecole ? [`École : ${ecole}`] : []),
  `Niveaux ou séries : ${t.niveaux}`,
  `Élèves : ${t.eleves}`,
  `Matières : ${t.matieres}`,
  'Options choisies :',
  ...OPTIONS_PACK.filter(o => choix.includes(o.id)).map(o => `- ${o.nom} : ${afficherPrix(prixOption(o, t))}`),
  `Total estimé : ${formaterFcfa(totalPack(choix, t))}`,
].join('\n');
