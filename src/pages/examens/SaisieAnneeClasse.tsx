import { useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronRight, FileText, Loader2, Search, Users } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useSchool } from '@/contexts/SchoolContext';
import { useSessionExamen, type SessionExamen } from '@/hooks/useExamensNationaux';
import { accesExamensNationaux } from '@/lib/modeGestion';
import { cycleDuNiveau, lireConfigScolarite } from '@/lib/configScolarite';
import { programmeProbable, programmesDuNiveau } from '@/lib/examensProgramme';
import { aSaisirIci, anneeASaisir, niveauxASaisir, situationAnnee, type SituationAnnee } from '@/lib/examensSaisie';
import { urlSaisieAnnee } from '@/components/examens/DossiersScolaires';
import { EditeurAnnee, type EtatEnregistrement } from '@/components/examens/EditeurAnnee';
import { nomComplet, useInfosCandidats, type DonneesSession, type InfosCandidat } from '@/components/examens/infosCandidat';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

// ═══════════════════════════════════════════════════════════════════════════
// SAISIE D'UNE ANNÉE PASSÉE, POUR UNE CLASSE DE CANDIDATS — élève par élève.
//
// L'école recopie un bulletin ou un livret : toutes les notes d'un élève
// d'un coup. À gauche, les élèves à saisir (recherche par nom, prénom,
// matricule) ; au centre, le grand tableau de l'année de l'élève choisi — le
// même que « Modifier » dans le dossier du candidat —, enregistré tout seul.
//
// Seuls les élèves qui ont VRAIMENT quelque chose à saisir sont listés : ceux
// qui ont vécu cette année dans SenClass sont repris de leurs bulletins.
// ═══════════════════════════════════════════════════════════════════════════

const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const SaisieAnneeClasse = () => {
  const { sessionId, classId = '', niveau: niveauUrl } = useParams();
  const navigate = useNavigate();
  const { school } = useAuth();
  const donnees = useSessionExamen(sessionId);
  const { session, candidats, cursus, loading, cursusLoading } = donnees;
  const infos = useInfosCandidats(session, candidats, cursus);

  if (!accesExamensNationaux(school)) return <Navigate to="/examens" replace />;
  if (loading) {
    return <div className="flex items-center justify-center py-24 text-muted-foreground gap-2"><Loader2 className="h-5 w-5 animate-spin" />Chargement…</div>;
  }
  if (!session) return <Navigate to="/examens" replace />;

  // La classe passée ouverte : celle de l'adresse, sinon la première qui a quelque chose à saisir.
  const niveaux = niveauxASaisir(session.type);
  const eleves = [...infos.values()].filter(i => i.classId === classId);
  const niveau = niveauUrl
    ? decodeURIComponent(niveauUrl)
    : niveaux.find(n => eleves.some(e => situationAnnee(e.lignes.find(l => l.niveau === n)) === 'a_saisir')) ?? niveaux[0];
  return (
    <SaisieNiveau key={niveau} session={session} donnees={donnees} infos={infos} cursusLoading={cursusLoading}
      classId={classId} niveau={niveau} niveaux={niveaux}
      choisirNiveau={n => navigate(urlSaisieAnnee(session.id, classId, n), { replace: true })} />
  );
};

const PASTILLE: Record<SituationAnnee, { classe: string; titre: string }> = {
  saisie: { classe: 'bg-green-500', titre: 'Notes saisies' },
  document: { classe: 'bg-blue-500', titre: 'Livret déposé, notes non saisies' },
  a_saisir: { classe: 'bg-muted-foreground/30', titre: 'À saisir' },
  senclass: { classe: 'bg-primary', titre: 'Repris de SenClass' },
};

/** La saisie d'UNE classe passée (2nde, 1ère…) : remontée à chaque changement de classe. */
const SaisieNiveau = ({ session, donnees, infos, cursusLoading, classId, niveau, niveaux, choisirNiveau }: {
  session: SessionExamen; donnees: DonneesSession; infos: Map<string, InfosCandidat>; cursusLoading: boolean;
  classId: string; niveau: string; niveaux: string[]; choisirNiveau: (n: string) => void;
}) => {
  const navigate = useNavigate();
  const { school } = useAuth();
  const ecole = useSchool();
  const config = lireConfigScolarite(school?.settings);
  const cycle = cycleDuNiveau(niveau);
  const nbPeriodes = cycle ? config[cycle].periodes : 2;
  const seuil = cycle ? config[cycle].seuil : 10;

  const eleves = useMemo(() => [...infos.values()].filter(i => i.classId === classId).sort((a, b) => nomComplet(a).localeCompare(nomComplet(b))), [infos, classId]);
  const situation = (i: InfosCandidat) => situationAnnee(i.lignes.find(l => l.niveau === niveau));
  // Un élève saisi reste dans la liste (« saisie ») : seuls ceux repris de SenClass n'y sont pas.
  const aSaisir = eleves.filter(i => aSaisirIci(situation(i)));
  const deSenclass = eleves.filter(i => !aSaisirIci(situation(i)));
  const nomClasse = eleves[0]?.classe ?? ecole.classes.find(c => c.id === classId)?.name ?? '';
  const programmes = useMemo(() => programmesDuNiveau(ecole, niveau), [ecole, niveau]);

  const [recherche, setRecherche] = useState('');
  const [choisi, setChoisi] = useState<string | null>(null);
  const [etat, setEtat] = useState<EtatEnregistrement>('idle');
  const visibles = aSaisir.filter(i => !recherche.trim() || sansAccents(`${i.nom} ${i.prenoms} ${i.matricule}`).includes(sansAccents(recherche.trim())));
  const actif = aSaisir.find(i => i.candidat.id === choisi) ?? aSaisir[0];
  const suivant = actif ? aSaisir[aSaisir.indexOf(actif) + 1] : undefined;
  const niveauSuivant = niveaux[niveaux.indexOf(niveau) + 1];

  // L'année de départ de l'élève choisi : celle déjà commencée, ou une neuve avec le programme du Cursus.
  const anneeDe = (i: InfosCandidat) => {
    const p = programmeProbable(programmes, i.serie);
    return anneeASaisir({
      type: session.type, anneeExamen: session.anneeScolaire, niveau, nbPeriodes,
      existante: i.lignes.find(l => l.niveau === niveau)?.annee,
      matieres: p?.matieres, serie: p?.serie,
    });
  };

  const retour = () => navigate(`/examens/${session.id}?rubrique=dossiers`);

  return (
    <div className="h-full flex">
      {/* ── Colonne des élèves ── */}
      <div className="w-64 border-r flex-shrink-0 flex flex-col bg-muted/10 overflow-hidden">
        <div className="p-3 border-b bg-background flex-shrink-0 space-y-2">
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Élèves</p>
            <p className="text-xs text-muted-foreground mt-0.5 truncate">{nomClasse} · leur {niveau}</p>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input placeholder="Nom, prénom, matricule..." value={recherche} onChange={e => setRecherche(e.target.value)} className="pl-8 h-8 text-sm" />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {visibles.map(i => {
            const est = i === actif;
            const p = PASTILLE[situation(i)];
            return (
              <button key={i.candidat.id} onClick={() => setChoisi(i.candidat.id)} title={p.titre}
                className={`w-full text-left flex items-center gap-2 px-2.5 py-2 rounded-lg transition-all text-sm ${est ? 'bg-primary text-primary-foreground shadow-sm' : 'hover:bg-muted text-foreground'}`}>
                <div className={`w-2 h-2 rounded-full flex-shrink-0 ${est ? 'bg-primary-foreground' : p.classe}`} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate leading-tight">{i.nom}</div>
                  <div className={`text-xs truncate ${est ? 'text-primary-foreground/75' : 'text-muted-foreground'}`}>{i.prenoms}{i.matricule ? ` · ${i.matricule}` : ''}</div>
                </div>
                {situation(i) === 'document' && <FileText className={`h-3.5 w-3.5 flex-shrink-0 ${est ? '' : 'text-blue-500'}`} />}
              </button>
            );
          })}
          {visibles.length === 0 && aSaisir.length > 0 && <p className="text-xs text-muted-foreground text-center py-6">Aucun élève pour « {recherche} »</p>}
        </div>
        {aSaisir.length > 0 && (
          <div className="p-3 border-t text-xs text-muted-foreground flex items-center gap-3 flex-shrink-0">
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500" />{aSaisir.filter(i => situation(i) === 'saisie').length} saisis</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-muted-foreground/30" />{aSaisir.filter(i => situation(i) !== 'saisie').length} restants</span>
          </div>
        )}
      </div>

      {/* ── L'année de l'élève choisi ── */}
      <div className="flex-1 min-w-0 overflow-y-auto">
        <div className="p-6 space-y-5">
          <div className="flex items-start gap-3">
            <Button variant="ghost" size="icon" className="flex-shrink-0 mt-0.5" onClick={retour}><ArrowLeft className="h-5 w-5" /></Button>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-sm text-muted-foreground mb-1 flex-wrap">
                <button onClick={() => navigate('/examens')} className="hover:text-foreground transition-colors">Examens</button>
                <ChevronRight className="h-3.5 w-3.5" />
                <button onClick={retour} className="hover:text-foreground transition-colors">{session.nom}</button>
                <ChevronRight className="h-3.5 w-3.5" />
                <span className="font-medium text-foreground truncate">{nomClasse}</span>
              </div>
              <h1 className="text-2xl font-bold text-foreground truncate">{actif ? nomComplet(actif) : `Classe de ${niveau}`}</h1>
              {actif && <p className="text-sm text-muted-foreground">Son année de {niveau}{actif.matricule ? ` · ${actif.matricule}` : ''}</p>}
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <span className="text-sm text-muted-foreground min-w-[120px] text-right">
                {etat === 'saving' && <span className="animate-pulse">Enregistrement...</span>}
                {etat === 'saved' && <span className="flex items-center gap-1 justify-end text-green-600"><Check className="h-3.5 w-3.5" />Enregistré</span>}
                {etat === 'error' && <span className="flex items-center gap-1 justify-end text-destructive"><AlertCircle className="h-3.5 w-3.5" />Erreur</span>}
                {etat === 'invalide' && <span className="flex items-center gap-1 justify-end text-amber-600"><AlertCircle className="h-3.5 w-3.5" />Case à corriger</span>}
              </span>
              <Select value={niveau} onValueChange={choisirNiveau}>
                <SelectTrigger className="w-40 h-9 text-sm" aria-label="Année à saisir"><SelectValue /></SelectTrigger>
                <SelectContent>{niveaux.map(n => <SelectItem key={n} value={n}>Classe de {n}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>

          {deSenclass.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2.5 text-sm text-green-800">
              <CheckCircle2 className="h-4 w-4 mt-0.5 flex-shrink-0" />
              <span>
                <strong>{deSenclass.length} élève{deSenclass.length > 1 ? 's' : ''}</strong> de cette classe {deSenclass.length > 1 ? 'ont' : 'a'} fait leur {niveau} dans SenClass :
                {' '}leurs notes sont reprises des bulletins, rien à saisir.
              </span>
            </div>
          )}

          {cursusLoading ? (
            <div className="flex items-center justify-center py-16 text-muted-foreground gap-2"><Loader2 className="h-5 w-5 animate-spin" />Lecture des bulletins…</div>
          ) : !actif ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center py-14 text-center">
                <CheckCircle2 className="h-12 w-12 text-green-500/60 mb-3" />
                <p className="font-medium">Rien à saisir</p>
                <p className="text-sm text-muted-foreground mt-1">Tous les élèves de {nomClasse} ont fait leur {niveau} dans SenClass.</p>
                {niveauSuivant
                  ? <Button className="mt-4 gap-1.5" onClick={() => choisirNiveau(niveauSuivant)}>Passer à la classe de {niveauSuivant}<ArrowRight className="h-4 w-4" /></Button>
                  : <Button variant="link" onClick={retour}>Retour aux dossiers scolaires</Button>}
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardContent className="p-5">
                  <EditeurAnnee
                    key={`${actif.candidat.id}|${niveau}`}
                    enLigne
                    annee={anneeDe(actif)}
                    programmes={programmes}
                    seuil={seuil}
                    onEtat={setEtat}
                    onEnregistrer={async a => {
                      await donnees.enregistrerAnnee(actif.candidat.studentProfileId, a);
                      await donnees.rechargerEleve(actif.candidat.studentProfileId);
                    }}
                  />
                </CardContent>
              </Card>
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" />Livret scanné et dossier imprimé : depuis le dossier de l'élève (rubrique Candidats).
                </p>
                {suivant ? (
                  <Button variant="outline" className="gap-1.5" onClick={() => setChoisi(suivant.candidat.id)}>
                    Élève suivant : {suivant.nom}<ArrowRight className="h-4 w-4" />
                  </Button>
                ) : niveauSuivant && (
                  <Button variant="outline" className="gap-1.5" onClick={() => choisirNiveau(niveauSuivant)}>
                    Classe suivante : {niveauSuivant}<ArrowRight className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default SaisieAnneeClasse;
