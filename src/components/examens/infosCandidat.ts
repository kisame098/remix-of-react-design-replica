import type { Candidat, useSessionExamen } from '@/hooks/useExamensNationaux';
import type { LigneDossier } from '@/lib/examens';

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
