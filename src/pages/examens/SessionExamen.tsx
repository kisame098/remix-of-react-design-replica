import { useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BarChart3, ClipboardCheck, FileCheck2, FolderOpen, Loader2, Settings2, Trophy, Users } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useSchool } from '@/contexts/SchoolContext';
import { useSessionExamen } from '@/hooks/useExamensNationaux';
import { accesExamensNationaux } from '@/lib/modeGestion';
import { LIBELLE_EXAMEN, lignesDossier } from '@/lib/examens';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ListeCandidats } from '@/components/examens/ListeCandidats';
import { SaisieParClasse } from '@/components/examens/SaisieParClasse';
import { DossierCandidat } from '@/components/examens/DossierCandidat';
import { ConfigurationSession } from '@/components/examens/ConfigurationSession';
import { PiecesAFournir } from '@/components/examens/PiecesAFournir';
import type { InfosCandidat } from '@/components/examens/infosCandidat';

// ═══════════════════════════════════════════════════════════════════════════
// ESPACE D'UNE SESSION D'EXAMEN — colonne de rubriques à gauche, comme
// Gestion des paiements. Les rubriques à venir (pièces, prévisions,
// résultats) sont annoncées, pas encore ouvertes.
// ═══════════════════════════════════════════════════════════════════════════

type Rubrique = 'candidats' | 'dossiers' | 'pieces' | 'previsions' | 'resultats' | 'configuration';

const RUBRIQUES: { id: Rubrique; label: string; description: string; icon: React.ElementType; bientot?: boolean }[] = [
  { id: 'candidats', label: 'Candidats', description: 'Liste et dossier de chacun', icon: Users },
  { id: 'dossiers', label: 'Dossiers scolaires', description: 'Saisir les années passées', icon: FolderOpen },
  { id: 'pieces', label: 'Pièces à fournir', description: 'Suivi des documents', icon: ClipboardCheck },
  { id: 'previsions', label: 'Prévisions', description: 'Taux de réussite estimé', icon: BarChart3, bientot: true },
  { id: 'resultats', label: 'Résultats', description: 'Résultats officiels', icon: Trophy, bientot: true },
  { id: 'configuration', label: 'Configuration', description: 'Examens blancs', icon: Settings2 },
];

const SessionExamen = () => {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { school } = useAuth();
  const { studentRecords, students, classes, filieres, getClassFiliereAssignment } = useSchool();
  const donnees = useSessionExamen(sessionId);
  const { session, candidats, cursus, loading, cursusLoading, erreur } = donnees;
  const [rubrique, setRubrique] = useState<Rubrique>('candidats');
  const [dossierOuvert, setDossierOuvert] = useState<string | null>(null);

  // Ce qu'on affiche d'un candidat : son profil, et sa classe de l'année de l'examen.
  const infos = useMemo(() => {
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

  if (!accesExamensNationaux(school)) return <Navigate to="/examens" replace />;

  if (loading) {
    return <div className="flex items-center justify-center py-24 text-muted-foreground gap-2"><Loader2 className="h-5 w-5 animate-spin" />Chargement…</div>;
  }
  if (!session) {
    return (
      <div className="p-6">
        <Card className="border-dashed">
          <CardContent className="py-16 text-center space-y-4">
            <p className="text-muted-foreground">{erreur ?? 'Cette session n\'existe plus.'}</p>
            <Button variant="outline" onClick={() => navigate('/examens')}>Retour aux sessions</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const ouvert = dossierOuvert ? infos.get(dossierOuvert) : undefined;

  return (
    <div className="h-full flex flex-col">
      <div className="px-6 py-4 border-b flex items-center gap-4 flex-shrink-0">
        <Button variant="ghost" size="icon" onClick={() => navigate('/examens')} title="Toutes les sessions">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="p-2.5 rounded-xl bg-primary/10">
          <FileCheck2 className="h-5 w-5 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-bold text-foreground truncate">{session.nom}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {LIBELLE_EXAMEN[session.type]} · année scolaire {session.anneeScolaire} · {candidats.length} candidat{candidats.length > 1 ? 's' : ''}
          </p>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex">
        <nav className="w-56 border-r flex-shrink-0 flex flex-col p-3 gap-1 bg-muted/10">
          {RUBRIQUES.map(r => {
            const actif = r.id === rubrique;
            return (
              <button
                key={r.id}
                data-guide={`examens:${r.id}`}
                disabled={r.bientot}
                onClick={() => setRubrique(r.id)}
                className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl text-left transition-all group ${
                  actif ? 'bg-primary text-primary-foreground shadow-sm'
                    : r.bientot ? 'opacity-50 cursor-not-allowed' : 'hover:bg-muted text-foreground'
                }`}
              >
                <r.icon className={`h-4 w-4 flex-shrink-0 ${actif ? 'text-primary-foreground' : 'text-muted-foreground group-hover:text-foreground'}`} />
                <div className="flex-1 min-w-0">
                  <p className={`text-sm font-medium ${actif ? 'text-primary-foreground' : ''}`}>{r.label}</p>
                  <p className={`text-xs truncate ${actif ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
                    {r.bientot ? 'Bientôt' : r.description}
                  </p>
                </div>
              </button>
            );
          })}
        </nav>

        <div className="flex-1 min-w-0 min-h-0 overflow-y-auto">
          {erreur && (
            <div className="mx-6 mt-4 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{erreur}</div>
          )}
          {rubrique === 'candidats' && (
            <ListeCandidats
              session={session} infos={infos} cursusLoading={cursusLoading}
              onOuvrir={id => setDossierOuvert(id)} donnees={donnees}
            />
          )}
          {rubrique === 'dossiers' && (
            <SaisieParClasse session={session} infos={infos} cursusLoading={cursusLoading} donnees={donnees} onOuvrir={id => setDossierOuvert(id)} />
          )}
          {rubrique === 'pieces' && <PiecesAFournir session={session} infos={infos} donnees={donnees} />}
          {rubrique === 'configuration' && <ConfigurationSession session={session} donnees={donnees} />}
        </div>
      </div>

      {ouvert && (
        <DossierCandidat
          session={session} infos={ouvert} annees={cursus.get(ouvert.candidat.studentProfileId) ?? []}
          donnees={donnees} onFermer={() => setDossierOuvert(null)}
        />
      )}
    </div>
  );
};

export default SessionExamen;
