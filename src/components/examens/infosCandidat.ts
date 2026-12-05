import { useMemo } from 'react';
import { useSchool } from '@/contexts/SchoolContext';
import type { Candidat, SessionExamen, useSessionExamen } from '@/hooks/useExamensNationaux';
import { lignesDossier, type AnneeCursus, type LigneDossier } from '@/lib/examens';

/** Ce que les écrans du module affichent d'un candidat. */
export interface InfosCandidat {
  candidat: Candidat;
  nom: string;
  prenoms: string;
  matricule: string;
  dateNaissance?: string;
  lieuNaissance?: string;
  sexe?: 'homme' | 'femme';
  /** Sa classe de l'année de l'examen. */
  classId?: string;
  classe?: string;
  serie?: string;
  /** Une ligne par année du cycle. */
  lignes: LigneDossier[];
}

export type DonneesSession = ReturnType<typeof useSessionExamen>;

export const nomComplet = (i: Pick<InfosCandidat, 'nom' | 'prenoms'>): string => `${i.nom} ${i.prenoms}`.trim();

/** Ce qu'on affiche de chaque candidat : son profil, et sa classe de l'année de l'examen. */
export const useInfosCandidats = (
  session: SessionExamen | null, candidats: Candidat[], cursus: Map<string, AnneeCursus[]>,
): Map<string, InfosCandidat> => {
  const { studentRecords, students, classes, filieres, getClassFiliereAssignment } = useSchool();
  return useMemo(() => {
    const m = new Map<string, InfosCandidat>();
    for (const c of candidats) {
      const profil = studentRecords.find(r => r.id === c.studentProfileId);
      const eleve = c.studentEnrollmentId ? students.find(s => s.id === c.studentEnrollmentId) : undefined;
      const classe = eleve?.classId ? classes.find(x => x.id === eleve.classId) : undefined;
      const affectation = classe && session ? getClassFiliereAssignment(classe.id, session.anneeScolaire) : undefined;
      m.set(c.id, {
        candidat: c,
        nom: (profil?.lastName ?? eleve?.lastName ?? '').toUpperCase(),
        prenoms: profil?.firstName ?? eleve?.firstName ?? '',
        matricule: profil?.uniqueId ?? eleve?.studentId ?? '',
        dateNaissance: profil?.dateOfBirth ?? eleve?.dateOfBirth,
        lieuNaissance: profil?.placeOfBirth ?? eleve?.placeOfBirth,
        sexe: profil?.sex ?? eleve?.sex,
        classId: classe?.id,
        classe: classe?.name,
        serie: affectation ? filieres.find(f => f.id === affectation.filiereId)?.name : undefined,
        lignes: session ? lignesDossier(session.type, cursus.get(c.studentProfileId) ?? []) : [],
      });
    }
    return m;
  }, [candidats, studentRecords, students, classes, filieres, getClassFiliereAssignment, session, cursus]);
};
