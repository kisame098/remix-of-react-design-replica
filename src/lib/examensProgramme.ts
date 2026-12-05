import {
  mergeFiliereChoiceGroups, mergeFiliereFacultativeSubjects, mergeFiliereMandatorySubjects,
  type Filiere, type FiliereChoiceGroup, type FiliereFacultativeSubject, type FiliereMandatorySubject, type NiveauDefaultSubject,
} from '@/contexts/SchoolContext';
import { isCompanionFiliere } from '@/lib/programmeCards';

// ═══════════════════════════════════════════════════════════════════════════
// MATIÈRES PROPOSÉES POUR SAISIR UNE ANNÉE PASSÉE — celles du Cursus de
// l'école, pour ce niveau et cette série (même fusion « base + niveau » que
// partout ailleurs : mergeFiliere*). Un créneau de choix (LV2…) devient une
// colonne à son nom : l'école précise la langue dans le dossier de l'élève.
// ═══════════════════════════════════════════════════════════════════════════

export interface ProgrammeCursus {
  /** Clé stable pour un <Select>. */
  cle: string;
  libelle: string;
  /** Nom de la série (lycée) ; absent au collège. */
  serie?: string;
  matieres: { matiere: string; coefficient: number | null; facultative?: boolean }[];
}

export interface DonneesCursus {
  filieres: Filiere[];
  filiereMandatorySubjects: FiliereMandatorySubject[];
  filiereFacultativeSubjects: FiliereFacultativeSubject[];
  filiereChoiceGroups: FiliereChoiceGroup[];
  niveauDefaultSubjects: NiveauDefaultSubject[];
}

const matieresFiliere = (d: DonneesCursus, filiereId: string, niveau: string): ProgrammeCursus['matieres'] => {
  const lignes = [
    ...mergeFiliereMandatorySubjects(d.filiereMandatorySubjects, filiereId, niveau).map(m => ({ ordre: m.ordering, matiere: m.name, coefficient: m.coefficient })),
    ...mergeFiliereChoiceGroups(d.filiereChoiceGroups, filiereId, niveau).map(g => ({ ordre: g.ordering, matiere: g.label, coefficient: g.coefficient })),
  ].sort((a, b) => a.ordre - b.ordre).map(({ matiere, coefficient }) => ({ matiere, coefficient }));
  const facultatives = mergeFiliereFacultativeSubjects(d.filiereFacultativeSubjects, filiereId, niveau)
    .map(m => ({ matiere: m.name, coefficient: m.coefficient, facultative: true }));
  return [...lignes, ...facultatives];
};

/** Les programmes possibles pour un niveau : un seul au collège, une série par programme au lycée. */
export const programmesDuNiveau = (d: DonneesCursus, niveau: string): ProgrammeCursus[] => {
  const series = d.filieres
    .filter(f => !isCompanionFiliere(f) && f.niveaux.includes(niveau))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(f => ({ cle: `filiere:${f.id}`, libelle: `${niveau} ${f.name}`, serie: f.name, matieres: matieresFiliere(d, f.id, niveau) }));
  if (series.length) return series;

  const compagnon = d.filieres.find(f => isCompanionFiliere(f) && f.niveaux[0] === niveau);
  const base = d.niveauDefaultSubjects
    .filter(s => s.niveau === niveau)
    .sort((a, b) => a.ordering - b.ordering)
    .map(s => ({ matiere: s.name, coefficient: s.coefficient, ...(s.isFacultative ? { facultative: true } : {}) }));
  const choix = compagnon ? matieresFiliere(d, compagnon.id, niveau) : [];
  return [{ cle: `niveau:${niveau}`, libelle: niveau, matieres: [...base, ...choix] }];
};

/**
 * Le programme le plus probable d'après la série de l'élève en année
 * d'examen : même nom (L2 en 1ère et en Tle), sinon même famille (L2 → L en
 * 2nde, S2 → S), sinon le premier.
 */
export const programmeProbable = (programmes: ProgrammeCursus[], serie: string | undefined): ProgrammeCursus | undefined => {
  if (!serie) return programmes[0];
  const s = serie.trim().toUpperCase();
  return programmes.find(p => p.serie?.toUpperCase() === s)
    ?? programmes.find(p => p.serie && s.startsWith(p.serie.toUpperCase().replace(/['’]/g, '').slice(0, 1)) && p.serie.length <= s.length)
    ?? programmes[0];
};
