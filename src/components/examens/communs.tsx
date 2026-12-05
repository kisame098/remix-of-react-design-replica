import { useAuth } from '@/contexts/AuthContext';
import { DocumentDialog } from '@/components/documents/DocumentDialog';
import { infosEcole, nomDeFichier } from '@/lib/documentsEcole';
import type { LigneDossier } from '@/lib/examens';
import type { SessionExamen } from '@/hooks/useExamensNationaux';
import type { AnneeCursus } from '@/lib/examens';
import { nomComplet, type InfosCandidat } from './infosCandidat';

const NIVEAU_COURT: Record<string, string> = { '2nde': '2nde', '1ère': '1ère', Tle: 'Tle', '6ème': '6e', '5ème': '5e', '4ème': '4e', '3ème': '3e' };

/** Une pastille par année du cycle : verte = notes, bleue = document seul, grise = manquante. */
export const PastillesAnnees = ({ lignes }: { lignes: LigneDossier[] }) => (
  <div className="flex gap-1">
    {lignes.map(l => (
      <span
        key={l.niveau}
        title={l.etat === 'notes' ? `${l.niveau} : notes présentes` : l.etat === 'document' ? `${l.niveau} : document déposé` : `${l.niveau} : à compléter`}
        className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold border ${
          l.etat === 'notes' ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : l.etat === 'document' ? 'bg-sky-50 text-sky-700 border-sky-200'
              : 'bg-muted text-muted-foreground border-dashed'
        }`}
      >
        {NIVEAU_COURT[l.niveau] ?? l.niveau}
      </span>
    ))}
  </div>
);

/** Les années à imprimer : le dossier figé s'il existe, sinon le dossier à jour. */
export const anneesAImprimer = (i: InfosCandidat, aJour: AnneeCursus[]): AnneeCursus[] =>
  i.candidat.dossierFige?.annees ?? aJour;

/** Fenêtre d'impression d'un ou plusieurs dossiers scolaires (un seul PDF). */
export const ImpressionDossiers = ({ session, dossiers, onFermer }: {
  session: SessionExamen;
  dossiers: { infos: InfosCandidat; annees: AnneeCursus[] }[];
  onFermer: () => void;
}) => {
  const { school } = useAuth();
  const seul = dossiers.length === 1 ? dossiers[0] : undefined;
  return (
    <DocumentDialog
      ouvert
      onFermer={onFermer}
      titre={seul ? `Dossier scolaire — ${nomComplet(seul.infos)}` : `Dossiers scolaires — ${dossiers.length} candidats`}
      description={seul?.infos.candidat.dossierFige
        ? `Version figée le ${new Date(seul.infos.candidat.figeLe!).toLocaleDateString('fr-FR')} : c'est elle qui a été déposée.`
        : 'Une page de récapitulatif, puis une page par année du cycle.'}
      nomFichier={seul ? `Dossier_${nomDeFichier(nomComplet(seul.infos))}` : `Dossiers_${nomDeFichier(session.nom)}`}
      typeDocument="fiche"
      generer={async ({ economique }) => {
        const { genererDossiersScolairesPdf } = await import('@/lib/dossierScolairePdf');
        return genererDossiersScolairesPdf({
          ecole: infosEcole(school),
          economique,
          session: { type: session.type, nom: session.nom, anneeScolaire: session.anneeScolaire },
          dossiers: dossiers.map(d => ({
            eleve: {
              nom: d.infos.nom, prenoms: d.infos.prenoms, matricule: d.infos.matricule,
              dateNaissance: d.infos.dateNaissance, lieuNaissance: d.infos.lieuNaissance, sexe: d.infos.sexe,
              classe: d.infos.classe, serie: d.infos.serie,
            },
            annees: d.annees,
          })),
        });
      }}
    />
  );
};
