import type { Grade, GradePeriod, Subject, SubjectSettingsData } from '@/contexts/SchoolContext';
import { NIVEAU_EXAMEN, NIVEAUX_DU_CYCLE, aDesNotes, cleMatiere, moyenneMatiere, type LigneDossier, type TypeExamen } from '@/lib/examens';
import type { EleveObserve, MatiereObservee, Observation } from '@/lib/examensPrevision';

// ═══════════════════════════════════════════════════════════════════════════
// Les notes d'un candidat, telles que la prévision les lit :
//   - chaque devoir actif et chaque composition de l'année de l'examen (pas la
//     moyenne du bulletin : le choix 2/3 meilleurs devoirs n'y entre pas) ;
//   - la note de chaque examen interne coché « examen blanc » ;
//   - la moyenne annuelle de chaque discipline des années passées fournies.
// Une matière désactivée pour l'élève, ou facultative, n'entre pas dans le
// calcul ; le coefficient est celui du bulletin (personnalisé s'il l'est).
// ═══════════════════════════════════════════════════════════════════════════

export interface DonneesAnnee {
  subjects: Subject[];
  grades: Grade[];
  gradePeriods: GradePeriod[];
  getSubjectSettings: (subjectId: string) => SubjectSettingsData | undefined;
}

const DEVOIRS = ['devoir1', 'devoir2', 'devoir3', 'devoir4', 'devoir5'] as const;
const ACTIF_PAR_DEFAUT = [true, true, true, false, false];

/** Les périodes de l'année de l'examen qui comptent, dans l'ordre : semestres et examens blancs cochés. */
export const periodesComptees = (periodes: GradePeriod[], anneeScolaire: string, examensBlancs: string[]): GradePeriod[] =>
  periodes
    .filter(p => p.academicYearLabel === anneeScolaire && (p.type === 'semester' || examensBlancs.includes(p.id)))
    .sort((a, b) => (a.startDate ?? '').localeCompare(b.startDate ?? '') || a.ordering - b.ordering);

export const observerEleve = (o: {
  enrollmentId: string;
  classId: string;
  type: TypeExamen;
  periodes: GradePeriod[];
  donnees: DonneesAnnee;
  lignes: LigneDossier[];
}): { eleve: EleveObserve; anneesFournies: number } => {
  const matieres = new Map<string, MatiereObservee>();
  o.periodes.forEach((periode, i) => {
    const blanc = periode.type === 'exam';
    for (const s of o.donnees.subjects) {
      if (s.classId !== o.classId || s.periodId !== periode.id || s.subjectType === 'facultative') continue;
      const reglage = o.donnees.getSubjectSettings(s.id);
      const perso = reglage?.studentSettings?.[o.enrollmentId];
      if (perso?.active === false) continue;
      const coef = perso?.customCoef ? parseFloat(perso.customCoef) : s.coefficient;
      const cle = cleMatiere(s.name);
      const m = matieres.get(cle) ?? { cle, nom: s.name, coefficient: coef, observations: [], anterieures: [] };
      // Le coefficient retenu est celui de la dernière période (celle qui ressemble le plus à l'examen).
      if (!blanc) { m.coefficient = Number.isFinite(coef) ? coef : s.coefficient; m.nom = s.name; }
      matieres.set(cle, m);

      const g = o.donnees.grades.find(x => x.studentEnrollmentId === o.enrollmentId && x.subjectId === s.id);
      if (!g) continue;
      const obs: Observation[] = [];
      if (blanc) {
        if (g.note !== undefined && g.note !== null) obs.push({ valeur: g.note, type: 'blanc', t: i + 0.5 });
      } else {
        DEVOIRS.forEach((d, j) => {
          const actif = reglage ? reglage[`${d}Active` as const] : ACTIF_PAR_DEFAUT[j];
          const v = g[d];
          if (actif && v !== undefined && v !== null) obs.push({ valeur: v, type: 'devoir', t: i + 0.1 * (j + 1) });
        });
        if (g.composition !== undefined && g.composition !== null) obs.push({ valeur: g.composition, type: 'composition', t: i + 0.8 });
      }
      m.observations.push(...obs.filter(x => Number.isFinite(x.valeur) && x.valeur >= 0 && x.valeur <= 20));
    }
  });

  // Années passées fournies, la plus récente d'abord.
  const passees = NIVEAUX_DU_CYCLE[o.type].filter(n => n !== NIVEAU_EXAMEN[o.type]).reverse()
    .map(n => o.lignes.find(l => l.niveau === n)?.annee)
    .filter((a): a is NonNullable<typeof a> => !!a && aDesNotes(a));
  for (const m of matieres.values()) {
    for (const a of passees) {
      const x = a.matieres.find(y => cleMatiere(y.matiere) === m.cle);
      const moy = x ? moyenneMatiere(x) : null;
      if (moy !== null) m.anterieures.push(moy);
    }
  }
  return { eleve: { id: o.enrollmentId, classId: o.classId, matieres: [...matieres.values()] }, anneesFournies: passees.length };
};
