import {
  NIVEAUX_DU_CYCLE, NIVEAU_EXAMEN, aDesNotes, anneeScolaireDuNiveau, anneeVide, redimensionnerPeriodes,
  type AnneeCursus, type LigneDossier, type TypeExamen,
} from '@/lib/examens';

// ═══════════════════════════════════════════════════════════════════════════
// SAISIE DES ANNÉES PASSÉES — qui a quelque chose à saisir, et où on en est.
//
// Un élève qui a vécu une année DANS SenClass n'a rien à saisir pour cette
// année : ses notes sont reprises des bulletins. Seuls restent les élèves
// venus d'ailleurs, ou ceux d'une école nouvelle sur SenClass.
//
// L'année de l'examen (Tle, 3ème) ne se saisit jamais ici : les candidats y
// sont inscrits, leurs notes sont dans Gestion des notes.
// ═══════════════════════════════════════════════════════════════════════════

/** Les années du cycle qui peuvent manquer : toutes sauf celle de l'examen. */
export const niveauxASaisir = (type: TypeExamen): string[] =>
  NIVEAUX_DU_CYCLE[type].filter(n => n !== NIVEAU_EXAMEN[type]);

export type SituationAnnee = 'senclass' | 'saisie' | 'document' | 'a_saisir';

/** Où en est un élève pour une année du cycle. */
export const situationAnnee = (ligne: LigneDossier | undefined): SituationAnnee => {
  const a = ligne?.annee;
  if (!a) return 'a_saisir';
  if ((a.source === 'senclass' || a.source === 'senclass_calcule') && aDesNotes(a)) return 'senclass';
  if (aDesNotes(a)) return 'saisie';
  if (a.document) return 'document';
  return 'a_saisir';
};

/** Les élèves qui passent par la saisie : tous sauf ceux que SenClass connaît déjà. */
export const aSaisirIci = (s: SituationAnnee): boolean => s !== 'senclass';

export interface StatsClasseNiveau {
  total: number;
  senclass: number;
  saisis: number;
  documents: number;
  restants: number;
  /** Part des élèves dont l'année est réglée (SenClass, saisie ou document). */
  pourcentage: number;
}

export const statsClasseNiveau = (situations: SituationAnnee[]): StatsClasseNiveau => {
  const n = (s: SituationAnnee) => situations.filter(x => x === s).length;
  const total = situations.length;
  const restants = n('a_saisir');
  return {
    total, senclass: n('senclass'), saisis: n('saisie'), documents: n('document'), restants,
    pourcentage: total ? Math.round(((total - restants) / total) * 100) : 0,
  };
};

/**
 * L'année à saisir d'un élève : celle déjà commencée (avec ses périodes), ou
 * une année neuve, avec les matières du programme du cursus.
 */
export const anneeASaisir = (o: {
  type: TypeExamen; anneeExamen: string; niveau: string; nbPeriodes: number;
  existante?: AnneeCursus;
  matieres?: { matiere: string; coefficient: number | null }[];
  serie?: string;
}): AnneeCursus => {
  if (o.existante && o.existante.source !== 'senclass' && o.existante.source !== 'senclass_calcule') {
    const a = o.existante.nbPeriodes < o.nbPeriodes ? redimensionnerPeriodes(o.existante, o.nbPeriodes) : o.existante;
    // Une matière du programme absente de l'année commencée est proposée, vide.
    const manquantes = (o.matieres ?? []).filter(m => !a.matieres.some(x => x.matiere === m.matiere));
    return manquantes.length
      ? { ...a, matieres: [...a.matieres, ...manquantes.map(m => ({ ...m, notes: Array.from({ length: a.nbPeriodes }, () => ({ note: null, rang: null })) }))] }
      : a;
  }
  return anneeVide({
    anneeScolaire: o.existante?.anneeScolaire ?? anneeScolaireDuNiveau(o.type, o.anneeExamen, o.niveau),
    niveau: o.niveau, nbPeriodes: o.nbPeriodes, matieres: o.matieres, serie: o.serie,
  });
};

/** Une matière est « saisie » quand chaque élève a au moins une note. */
export const matiereComplete = (annees: AnneeCursus[], matiere: string): boolean =>
  annees.length > 0 && annees.every(a => a.matieres.find(m => m.matiere === matiere)?.notes.some(n => n.note !== null));
