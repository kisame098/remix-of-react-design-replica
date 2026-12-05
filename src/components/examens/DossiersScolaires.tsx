import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, CheckCircle2, ChevronRight, Loader2, Users } from 'lucide-react';
import type { SessionExamen } from '@/hooks/useExamensNationaux';
import { LIBELLE_EXAMEN, NIVEAU_EXAMEN } from '@/lib/examens';
import { niveauxASaisir, situationAnnee, statsClasseNiveau } from '@/lib/examensSaisie';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import type { InfosCandidat } from './infosCandidat';

// ═══════════════════════════════════════════════════════════════════════════
// DOSSIERS SCOLAIRES — comme Gestion des notes : une carte par classe
// d'examen (Tle S1, 3ème A…). La carte dit, pour chaque classe passée (2nde,
// 1ère…), ce qui reste à saisir ; un clic ouvre la saisie, où l'on choisit la
// classe passée comme on choisit le programme.
// ═══════════════════════════════════════════════════════════════════════════

/** La saisie d'une classe d'examen : elle s'ouvre sur la première classe passée qui a quelque chose à saisir. */
export const urlSaisieClasse = (sessionId: string, classId: string) => `/examens/${sessionId}/dossiers/${classId}`;

export const urlSaisieAnnee = (sessionId: string, classId: string, niveau: string) =>
  `/examens/${sessionId}/dossiers/${classId}/${encodeURIComponent(niveau)}`;

export const DossiersScolaires = ({ session, infos, cursusLoading }: {
  session: SessionExamen;
  infos: Map<string, InfosCandidat>;
  cursusLoading: boolean;
}) => {
  const navigate = useNavigate();
  const niveaux = niveauxASaisir(session.type);

  const classes = useMemo(() => {
    const m = new Map<string, { id: string; nom: string; eleves: InfosCandidat[] }>();
    for (const i of infos.values()) {
      if (!i.classId) continue;
      const c = m.get(i.classId) ?? { id: i.classId, nom: i.classe ?? '', eleves: [] };
      c.eleves.push(i);
      m.set(i.classId, c);
    }
    return [...m.values()].sort((a, b) => a.nom.localeCompare(b.nom));
  }, [infos]);

  return (
    <div className="p-6 space-y-8">
      <div>
        <h2 className="text-xl font-bold text-foreground">Dossiers scolaires</h2>
        <p className="text-sm text-muted-foreground mt-0.5">
          Les notes des années vécues dans SenClass sont reprises toutes seules. Ne restent à saisir que les élèves
          venus d'une autre école, ou les années d'avant SenClass. La {NIVEAU_EXAMEN[session.type]} est dans Gestion des notes.
        </p>
      </div>

      {cursusLoading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground gap-2">
          <Loader2 className="h-5 w-5 animate-spin" />Lecture des bulletins des années passées…
        </div>
      ) : classes.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-14 text-muted-foreground">
            <Users className="h-12 w-12 mb-3 opacity-40" />
            <p>Aucun candidat pour {session.nom}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {classes.map(c => {
            // Pour chaque classe passée : où en sont les élèves de cette classe d'examen.
            const parNiveau = niveaux.map(n => ({ n, s: statsClasseNiveau(c.eleves.map(e => situationAnnee(e.lignes.find(l => l.niveau === n)))) }));
            const total = parNiveau.reduce((t, x) => t + x.s.total, 0);
            const restants = parNiveau.reduce((t, x) => t + x.s.restants, 0);
            const pourcentage = total ? Math.round(((total - restants) / total) * 100) : 0;
            const toutSenclass = parNiveau.every(x => x.s.senclass === x.s.total);
            return (
              <button key={c.id} onClick={() => navigate(urlSaisieClasse(session.id, c.id))} className="text-left group" data-guide="examens:carte-dossier">
                <Card className="hover:shadow-md hover:border-primary/40 transition-all h-full cursor-pointer">
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between mb-3">
                      <div className={`p-2 rounded-lg ${pourcentage === 100 ? 'bg-green-500/10 text-green-600' : 'bg-primary/10 text-primary'}`}>
                        {pourcentage === 100 ? <CheckCircle2 className="h-5 w-5" /> : <BookOpen className="h-5 w-5" />}
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors mt-1" />
                    </div>
                    <h4 className="font-semibold text-foreground">{c.nom}</h4>
                    <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1">
                      <Users className="h-3 w-3" />{c.eleves.length} candidat{c.eleves.length > 1 ? 's' : ''} au {LIBELLE_EXAMEN[session.type]}
                    </p>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                          <div className={`h-full rounded-full transition-all ${pourcentage === 100 ? 'bg-green-500' : 'bg-primary'}`} style={{ width: `${pourcentage}%` }} />
                        </div>
                        <span className="text-xs text-muted-foreground flex-shrink-0">{pourcentage}%</span>
                      </div>
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {toutSenclass
                          ? <Badge className="text-xs font-normal bg-green-500 hover:bg-green-500">Tout est dans SenClass</Badge>
                          : parNiveau.map(({ n, s }) => (
                            <Badge key={n} variant={s.restants ? 'outline' : 'secondary'}
                              className={`text-xs font-normal ${s.restants ? 'border-primary/40 text-primary' : ''}`}>
                              {n} : {s.restants ? `${s.restants} à saisir` : 'complet'}
                            </Badge>
                          ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
