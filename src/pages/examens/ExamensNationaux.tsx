import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileCheck2, Loader2, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useSchool } from '@/contexts/SchoolContext';
import { useSchoolYear } from '@/contexts/SchoolYearContext';
import { useSessionsExamen, type CandidatPropose } from '@/hooks/useExamensNationaux';
import { accesExamensNationaux } from '@/lib/modeGestion';
import { LIBELLE_EXAMEN, NIVEAU_EXAMEN, nomParDefautSession, type TypeExamen } from '@/lib/examens';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from '@/hooks/use-toast';
import { signalerGuide } from '@/lib/signauxGuide';

// ═══════════════════════════════════════════════════════════════════════════
// EXAMENS NATIONAUX — un bloc par session (« Bac 2027 », « BFEM 2027 »),
// comme les Promotions. Cliquer un bloc ouvre son espace (SessionExamen).
// ═══════════════════════════════════════════════════════════════════════════

const ExamensNationaux = () => {
  const navigate = useNavigate();
  const { school } = useAuth();
  const { classes, students, studentEnrollments } = useSchool();
  const { currentYear } = useSchoolYear();
  const { sessions, effectifs, loading, erreur, creerSession, renommerSession, supprimerSession } = useSessionsExamen();

  const [creation, setCreation] = useState(false);
  const [type, setType] = useState<TypeExamen>('bac');
  const [nom, setNom] = useState('');
  const [nomTouche, setNomTouche] = useState(false);
  const [classesCochees, setClassesCochees] = useState<Set<string> | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [aRenommer, setARenommer] = useState<{ id: string; nom: string } | null>(null);
  const [aSupprimer, setASupprimer] = useState<{ id: string; nom: string } | null>(null);

  const anneeScolaire = currentYear?.id ?? '';
  const nomAffiche = nomTouche ? nom : nomParDefautSession(type, anneeScolaire);

  // Les classes de Terminale (Bac) ou de 3ème (BFEM), avec leurs élèves de l'année.
  const classesDuNiveau = useMemo(() => classes
    .filter(c => c.niveau === NIVEAU_EXAMEN[type])
    .map(c => ({ classe: c, eleves: students.filter(s => s.classId === c.id) }))
    .filter(x => x.eleves.length > 0)
    .sort((a, b) => a.classe.name.localeCompare(b.classe.name)), [classes, students, type]);
  const cochees = classesCochees ?? new Set(classesDuNiveau.map(x => x.classe.id));
  const proposes: CandidatPropose[] = classesDuNiveau
    .filter(x => cochees.has(x.classe.id))
    .flatMap(x => x.eleves.flatMap(e => {
      const inscription = studentEnrollments.find(i => i.id === e.id);
      return inscription ? [{ studentProfileId: inscription.studentProfileId, studentEnrollmentId: e.id }] : [];
    }));

  const ouvrirCreation = () => {
    const dejaBac = sessions.some(s => s.type === 'bac' && s.anneeScolaire === anneeScolaire);
    setType(dejaBac ? 'bfem' : 'bac');
    setNom(''); setNomTouche(false); setClassesCochees(null); setCreation(true);
  };

  const creer = async () => {
    if (!anneeScolaire) return;
    setEnCours(true);
    try {
      const s = await creerSession({ type, anneeScolaire, nom: nomAffiche || nomParDefautSession(type, anneeScolaire), candidats: proposes });
      setCreation(false);
      signalerGuide('session-examen-creee');
      toast({ title: `${s.nom} créée`, description: `${proposes.length} candidat${proposes.length > 1 ? 's' : ''} ajouté${proposes.length > 1 ? 's' : ''}.` });
      navigate(`/examens/${s.id}`);
    } catch (e) {
      toast({ title: 'Session non créée', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setEnCours(false);
    }
  };

  if (!accesExamensNationaux(school)) {
    return (
      <div className="p-6">
        <Card className="border-dashed">
          <CardContent className="py-16 text-center">
            <FileCheck2 className="w-14 h-14 mx-auto mb-4 text-muted-foreground/50" />
            <h3 className="text-lg font-semibold text-foreground mb-2">Réservé aux écoles du secondaire</h3>
            <p className="text-muted-foreground">Le module Examens (Bac, BFEM) concerne les collèges et lycées. Les écoles de formation ont leur propre module Examens.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <FileCheck2 className="h-6 w-6 text-primary" />
            Examens (Bac, BFEM)
          </h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Une session par examen et par année : ses candidats et leur dossier scolaire (les notes de chaque année
            du cycle), prêt à imprimer pour le dépôt.
          </p>
        </div>
        <Button data-guide="session:nouvelle" size="sm" className="gap-2" onClick={ouvrirCreation} disabled={!anneeScolaire}>
          <Plus className="h-3.5 w-3.5" />Nouvelle session
        </Button>
      </div>

      {erreur ? (
        <Card className="border-destructive/40">
          <CardContent className="py-6 text-sm text-destructive">{erreur}</CardContent>
        </Card>
      ) : loading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground gap-2">
          <Loader2 className="h-5 w-5 animate-spin" />Chargement…
        </div>
      ) : sessions.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-16 text-center">
            <FileCheck2 className="w-14 h-14 mx-auto mb-4 text-muted-foreground/50" />
            <h3 className="text-lg font-semibold text-foreground mb-2">Aucune session d'examen</h3>
            <p className="text-muted-foreground mb-6">
              Créez la session du Bac ou du BFEM de cette année : les élèves de Terminale ou de 3ème sont proposés d'office.
            </p>
            <Button onClick={ouvrirCreation} className="gap-2"><Plus className="h-4 w-4" />Nouvelle session</Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {sessions.map(s => (
            <Card
              key={s.id} role="button" tabIndex={0} data-guide="session:carte"
              className="group h-full flex flex-col cursor-pointer hover:shadow-lg transition-all hover:border-primary/50"
              onClick={() => navigate(`/examens/${s.id}`)}
              onKeyDown={e => { if (e.key === 'Enter') navigate(`/examens/${s.id}`); }}
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="text-base truncate">{s.nom}</CardTitle>
                    <span className="inline-block mt-1 rounded-full px-2 py-0.5 text-[10px] font-medium bg-primary/10 text-primary">
                      {LIBELLE_EXAMEN[s.type]} · {s.anneeScolaire}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 flex-shrink-0" onClick={e => e.stopPropagation()}>
                    <Button variant="ghost" size="icon" className="h-6 w-6" title="Renommer" onClick={() => setARenommer({ id: s.id, nom: s.nom })}>
                      <Pencil className="h-3 w-3" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive" title="Supprimer"
                      onClick={() => setASupprimer({ id: s.id, nom: s.nom })}>
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex-1 flex flex-col justify-end">
                <Badge variant="outline" className="w-fit gap-1.5">
                  <Users className="h-3 w-3" />{effectifs[s.id] ?? 0} candidat{(effectifs[s.id] ?? 0) > 1 ? 's' : ''}
                </Badge>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* ── Nouvelle session ── */}
      <Dialog open={creation} onOpenChange={setCreation}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvelle session d'examen</DialogTitle>
            <DialogDescription>Année scolaire {anneeScolaire}. Les candidats pourront être ajoutés ou retirés ensuite.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-2" data-guide="session:type">
              <Label>Examen</Label>
              <RadioGroup value={type} onValueChange={(v: TypeExamen) => { setType(v); setClassesCochees(null); }} className="flex gap-6 pt-1">
                {(['bac', 'bfem'] as TypeExamen[]).map(t => (
                  <div key={t} className="flex items-center gap-2">
                    <RadioGroupItem value={t} id={`examen-${t}`} />
                    <Label htmlFor={`examen-${t}`}>{t === 'bac' ? 'Baccalauréat' : 'BFEM'}</Label>
                  </div>
                ))}
              </RadioGroup>
            </div>

            <div className="space-y-2">
              <Label htmlFor="session-nom">Nom de la session</Label>
              <Input id="session-nom" value={nomAffiche} onChange={e => { setNom(e.target.value); setNomTouche(true); }} />
            </div>

            <div className="space-y-2" data-guide="session:classes">
              <Label>Candidats proposés : classes de {NIVEAU_EXAMEN[type] === 'Tle' ? 'Terminale' : '3ème'}</Label>
              {classesDuNiveau.length === 0 ? (
                <p className="text-sm text-muted-foreground border rounded-lg p-3">
                  Aucune classe de niveau « {NIVEAU_EXAMEN[type]} » avec des élèves cette année. La session sera créée vide ;
                  vous pourrez y ajouter des élèves.
                </p>
              ) : (
                <div className="border rounded-lg p-3 space-y-2 max-h-56 overflow-y-auto">
                  {classesDuNiveau.map(({ classe, eleves }) => (
                    <label key={classe.id} className="flex items-center gap-2 text-sm cursor-pointer">
                      <Checkbox
                        checked={cochees.has(classe.id)}
                        onCheckedChange={() => {
                          const n = new Set(cochees);
                          if (n.has(classe.id)) n.delete(classe.id); else n.add(classe.id);
                          setClassesCochees(n);
                        }}
                      />
                      <span className="flex-1">{classe.name}</span>
                      <span className="text-xs text-muted-foreground">{eleves.length} élève{eleves.length > 1 ? 's' : ''}</span>
                    </label>
                  ))}
                </div>
              )}
              <p className="text-xs text-muted-foreground">{proposes.length} candidat{proposes.length > 1 ? 's' : ''} au total.</p>
            </div>

            <Button data-guide="session:creer" onClick={creer} className="w-full" disabled={enCours || !nomAffiche.trim()}>
              {enCours && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Créer la session
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Renommer ── */}
      <Dialog open={!!aRenommer} onOpenChange={o => !o && setARenommer(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Renommer la session</DialogTitle></DialogHeader>
          <div className="space-y-4 pt-2">
            <Input value={aRenommer?.nom ?? ''} onChange={e => setARenommer(r => r ? { ...r, nom: e.target.value } : r)} />
            <Button className="w-full" disabled={!aRenommer?.nom.trim()} onClick={async () => {
              if (!aRenommer) return;
              try { await renommerSession(aRenommer.id, aRenommer.nom); setARenommer(null); }
              catch (e) { toast({ title: 'Non renommée', description: (e as Error).message, variant: 'destructive' }); }
            }}>Enregistrer</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Supprimer ── */}
      <AlertDialog open={!!aSupprimer} onOpenChange={o => !o && setASupprimer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer « {aSupprimer?.nom} » ?</AlertDialogTitle>
            <AlertDialogDescription>
              La liste des candidats et les dossiers figés de cette session disparaissent. Les notes saisies pour les
              années passées des élèves sont gardées : elles servent à leurs autres dossiers.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={async () => {
              if (!aSupprimer) return;
              try { await supprimerSession(aSupprimer.id); toast({ title: 'Session supprimée' }); }
              catch (e) { toast({ title: 'Non supprimée', description: (e as Error).message, variant: 'destructive' }); }
              setASupprimer(null);
            }}>Supprimer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default ExamensNationaux;
