import type { PermissionKey } from '@/lib/permissions';

// ═══════════════════════════════════════════════════════════════════════════
// MODE DE GESTION D'UNE ÉCOLE
//
//   classique      : le système actuel (classes, notes, cursus…). Par défaut.
//   formation_pro  : gestion d'un centre de formation professionnelle
//                    (formations, promotions, examens à tours, stages…).
//
// Le mode est choisi par le chef du système (jamais par l'école) et ne change
// que les ÉCRANS : aucune donnée n'est modifiée ni supprimée en basculant.
// ═══════════════════════════════════════════════════════════════════════════

export type ModeGestion = 'classique' | 'formation_pro';

export const LIBELLES_MODE: Record<ModeGestion, string> = {
  classique: 'Classique',
  formation_pro: 'Formation professionnelle',
};

/** Tolérant : une école sans colonne (ancienne réponse en cache) reste classique. */
export const modeDeLEcole = (school: { management_mode?: string | null } | null | undefined): ModeGestion =>
  school?.management_mode === 'formation_pro' ? 'formation_pro' : 'classique';

export const estFormationPro = (school: { management_mode?: string | null } | null | undefined): boolean =>
  modeDeLEcole(school) === 'formation_pro';

export type IconeMenu =
  | 'dashboard' | 'inscription' | 'eleves' | 'profs' | 'classes' | 'notes' | 'cursus' | 'emploi'
  | 'presences' | 'paiements' | 'salaires' | 'identifiants'
  | 'apercu' | 'formations' | 'promotions' | 'evaluations' | 'examens' | 'stages' | 'documents' | 'financements' | 'siteweb' | 'packs';

export interface ItemMenu {
  title: string;
  url: string;
  icon: IconeMenu;
  permission?: PermissionKey;
  /** Rubrique annoncée mais pas encore développée. */
  bientot?: boolean;
  /** Regroupe visuellement les rubriques du mode formation. */
  groupe?: 'formation_pro';
  /** Nouveauté réservée aux écoles bêta-testeuses. */
  beta?: boolean;
}

const DASHBOARD: ItemMenu = { title: 'Dashboard', url: '/dashboard', icon: 'dashboard' };
const INSCRIPTION_ELEVES: ItemMenu = { title: 'Inscription Élèves', url: '/inscription', icon: 'inscription', permission: 'students' };
const GESTION_ELEVES: ItemMenu = { title: 'Gestion Élèves', url: '/eleves', icon: 'eleves', permission: 'students' };
const INSCRIPTION_PROFS: ItemMenu = { title: 'Inscription Profs', url: '/inscription-prof', icon: 'profs', permission: 'teachers' };
const GESTION_PROFS: ItemMenu = { title: 'Gestion Profs', url: '/professeurs', icon: 'profs', permission: 'teachers' };
const GESTION_CLASSE: ItemMenu = { title: 'Gestion Classe', url: '/classes', icon: 'classes', permission: 'classes' };
const GESTION_NOTES: ItemMenu = { title: 'Gestion Notes', url: '/notes', icon: 'notes', permission: 'grades' };
const CURSUS: ItemMenu = { title: 'Cursus', url: '/filieres', icon: 'cursus', permission: 'grades' };
const EMPLOIS: ItemMenu = { title: 'Emplois du Temps', url: '/emplois-du-temps', icon: 'emploi', permission: 'schedule' };
const PRESENCES: ItemMenu = { title: 'Gestion Présences', url: '/presences', icon: 'presences', permission: 'attendance' };
const PAIEMENTS: ItemMenu = { title: 'Gestion Paiements', url: '/paiements', icon: 'paiements', permission: 'payments' };
const SALAIRES: ItemMenu = { title: 'Gestion Salaires', url: '/salaires', icon: 'salaires', permission: 'payroll' };
const IDENTIFIANTS: ItemMenu = { title: 'Gestion Identifiants', url: '/identifiants', icon: 'identifiants', permission: 'credentials' };
/** Modèles HTML de l'école (certificats, attestations…) — mode classique seulement : la formation pro a sa propre rubrique Documents. */
const DOCUMENTS_ECOLE: ItemMenu = { title: 'Documents', url: '/documents', icon: 'documents', permission: 'students' };
/** Bac et BFEM : candidats, dossiers scolaires (docs/examens_nationaux_cahier_des_charges.md). Écoles bêta-testeuses. */
export const RUBRIQUE_EXAMENS_NATIONAUX: ItemMenu = { title: 'Examens (Bac, BFEM)', url: '/examens', icon: 'examens', permission: 'examens' };

/**
 * Rubriques propres au mode formation professionnelle. Pour l'instant, chacune
 * ouvre une page « en cours de développement » ; `description` dit ce qu'elle
 * contiendra. Elles réutilisent la permission « Notes » du personnel.
 */
export const RUBRIQUES_FORMATION_PRO: (ItemMenu & { description: string })[] = [
  { title: "Vue d'ensemble", url: '/formation', icon: 'apercu', permission: 'grades', bientot: true, groupe: 'formation_pro',
    description: "Effectifs par formation et par promotion, stages en cours, examens à venir." },
  { title: 'Formations', url: '/formation/formations', icon: 'formations', permission: 'grades', groupe: 'formation_pro',
    description: "Le catalogue de l'école : formations, années, options et matières avec coefficients et volumes horaires. Modèles hôtellerie-restauration fournis." },
  { title: 'Promotions', url: '/formation/promotions', icon: 'promotions', permission: 'grades', groupe: 'formation_pro',
    description: "Les groupes d'élèves d'une formation, avec leurs dates de début et de fin, en cours du jour ou du soir." },
  { title: 'Évaluations', url: '/formation/evaluations', icon: 'evaluations', permission: 'grades', groupe: 'formation_pro',
    description: "La formule de notation de l'année (contrôle continu, TP, examens…) et la saisie des notes par matière." },
  { title: 'Examens', url: '/formation/examens', icon: 'examens', permission: 'grades', groupe: 'formation_pro',
    description: "Examens blancs et officiels à un ou plusieurs tours : épreuves, notes éliminatoires, décisions et mentions, verrouillage des résultats." },
  { title: 'Stages', url: '/formation/stages', icon: 'stages', permission: 'grades', groupe: 'formation_pro',
    description: "Le suivi des stages en entreprise : établissement d'accueil, dates, encadrant, appréciation et note." },
  { title: 'Documents', url: '/formation/documents', icon: 'documents', permission: 'grades', groupe: 'formation_pro',
    description: "Relevés, bulletins, attestations et diplômes de l'école, avec son identité (autorisation, NINEA, RC…)." },
];

/** Pages du mode classique qui n'existent plus dans le mode formation professionnelle. */
export const URLS_CLASSIQUES_MASQUEES = ['/classes', '/notes', '/filieres', '/documents', '/examens'] as const;

/**
 * Apprenants financés (3FPT…) : la rubrique n'apparaît que si l'école a
 * activé les financements (Paramètres → Financements).
 */
export const RUBRIQUE_FINANCEMENTS: ItemMenu = {
  title: 'Financements', url: '/formation/financements', icon: 'financements', permission: 'financements', groupe: 'formation_pro',
};

/**
 * Site web de l'école : ouvert à toutes les écoles (gratuites comme payantes),
 * pour le directeur seulement.
 */
export const accesSiteWeb = (school: object | null | undefined, accountRole: string | null | undefined): boolean =>
  !!school && accountRole === 'admin';

/** Examens nationaux : toutes les écoles en mode classique (le mode formation a son propre module Examens). */
export const accesExamensNationaux = (school: { management_mode?: string | null } | null | undefined): boolean =>
  !!school && modeDeLEcole(school) === 'classique';

export const RUBRIQUE_SITE_WEB: ItemMenu = { title: 'Site web', url: '/site-web', icon: 'siteweb' };

/**
 * Packs : services vendus par SenClass (examen blanc BFEM/Bac pour commencer).
 * Directeur seulement — c'est une dépense de l'école — et mode classique.
 */
export const RUBRIQUE_PACKS: ItemMenu = { title: 'Packs', url: '/packs', icon: 'packs' };

export const accesPacks = (school: { management_mode?: string | null } | null | undefined, accountRole: string | null | undefined): boolean =>
  !!school && accountRole === 'admin' && modeDeLEcole(school) === 'classique';

export const menuPourMode = (mode: ModeGestion, options: { financements?: boolean; siteWeb?: boolean; examens?: boolean; packs?: boolean } = {}): ItemMenu[] => {
  const siteWeb = options.siteWeb ? [RUBRIQUE_SITE_WEB] : [];
  if (mode === 'formation_pro') {
    return [
      DASHBOARD, INSCRIPTION_ELEVES, GESTION_ELEVES, INSCRIPTION_PROFS, GESTION_PROFS,
      ...RUBRIQUES_FORMATION_PRO,
      ...(options.financements ? [RUBRIQUE_FINANCEMENTS] : []),
      EMPLOIS, PRESENCES, PAIEMENTS, SALAIRES, IDENTIFIANTS, ...siteWeb,
    ];
  }
  return [
    DASHBOARD, INSCRIPTION_ELEVES, GESTION_ELEVES, INSCRIPTION_PROFS, GESTION_PROFS,
    GESTION_CLASSE, GESTION_NOTES, CURSUS, ...(options.examens ? [RUBRIQUE_EXAMENS_NATIONAUX] : []), ...(options.packs ? [RUBRIQUE_PACKS] : []), EMPLOIS, PRESENCES, PAIEMENTS, SALAIRES, IDENTIFIANTS, DOCUMENTS_ECOLE, ...siteWeb,
  ];
};

// ─── Rubrique active du menu ────────────────────────────────────────────────
// Deux rubriques peuvent se chevaucher par préfixe (« Vue d'ensemble » sur
// /formation, « Formations » sur /formation/formations) : sur une page comme
// /formation/formations/f1/niveaux/n1, TOUTES deux matchent par préfixe et
// s'allumaient en même temps. Seule la plus précise (l'URL la plus longue qui
// matche) doit s'allumer.
export const urlMenuActive = (menu: ItemMenu[], pathname: string): string | null => {
  const correspondances = menu.filter(item => pathname === item.url || pathname.startsWith(`${item.url}/`));
  if (correspondances.length === 0) return null;
  return correspondances.reduce((plusLongue, item) => item.url.length > plusLongue.url.length ? item : plusLongue).url;
};
