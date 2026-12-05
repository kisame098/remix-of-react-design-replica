import { useMemo, useState } from 'react';
import { FolderOpen, Loader2, Lock, Printer, Search, Trash2, UserPlus } from 'lucide-react';
import { useSchool } from '@/contexts/SchoolContext';
import type { SessionExamen } from '@/hooks/useExamensNationaux';
import { dossierComplet } from '@/lib/examens';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from '@/hooks/use-toast';
import { ImpressionDossiers, PastillesAnnees, anneesAImprimer } from './communs';
import { nomComplet, type DonneesSession, type InfosCandidat } from './infosCandidat';

const TOUTES = '__toutes__';

const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const ListeCandidats = ({ session, infos, cursusLoading, onOuvrir, donnees }: {
  session: SessionExamen;
  infos: Map<string, InfosCandidat>;
  cursusLoading: boolean;
  onOuvrir: (candidatId: string) => void;
  donnees: DonneesSession;
}) => {
  const { students, studentEnrollments, classes } = useSchool();
  const [recherche, setRecherche] = useState('');
  const [classe, setClasse] = useState(TOUTES);
  const [etat, setEtat] = useState<'tous' | 'complets' | 'incomplets'>('tous');
  const [aRetirer, setARetirer] = useState<InfosCandidat | null>(null);
  const [impression, setImpression] = useState<InfosCandidat[] | null>(null);
  const [ajout, setAjout] = useState(false);

  const liste = useMemo(() => [...infos.values()]
    .filter(i => classe === TOUTES || i.classId === classe)
    .filter(i => !recherche.trim() || sansAccents(`${i.nom} ${i.prenoms} ${i.matricule}`).includes(sansAccents(recherche.trim())))
    .filter(i => etat === 'tous' || (etat === 'complets') === dossierComplet(i.lignes))
    .sort((a, b) => (a.classe ?? '').localeCompare(b.classe ?? '') || nomComplet(a).localeCompare(nomComplet(b))),
  [infos, classe, recherche, etat]);

  const classesDesCandidats = useMemo(() => {
    const ids = new Set([...infos.values()].map(i => i.classId).filter(Boolean));
    return classes.filter(c => ids.has(c.id)).sort((a, b) => a.name.localeCompare(b.name));
  }, [infos, classes]);

  const complets = [...infos.values()].filter(i => dossierComplet(i.lignes)).length;

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Candidats</h2>
          <p className="text-sm text-muted-foreground">
            {cursusLoading ? 'Lecture des années passées…' : `${complets} dossier${complets > 1 ? 's' : ''} complet${complets > 1 ? 's' : ''} sur ${infos.size}.`}
            {' '}Chaque pastille est une année du cycle : verte = notes, bleue = document déposé, grise = à compléter.
          </p>
        </div>
        <Button size="sm" variant="outline" className="gap-2" onClick={() => setAjout(true)}>
          <UserPlus className="h-3.5 w-3.5" />Ajouter des candidats
        </Button>
      </div>

      <Card>
        <CardContent className="py-4 flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Rechercher un élève (nom, matricule)…" value={recherche} onChange={e => setRecherche(e.target.value)} className="pl-9" />
          </div>
          <Select value={classe} onValueChange={setClasse}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={TOUTES}>Toutes les classes</SelectItem>
              {classesDesCandidats.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={etat} onValueChange={v => setEtat(v as typeof etat)}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="tous">Tous les dossiers</SelectItem>
              <SelectItem value="complets">Dossiers complets</SelectItem>
              <SelectItem value="incomplets">Dossiers à compléter</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" className="gap-2" disabled={liste.length === 0 || cursusLoading} onClick={() => setImpression(liste)}>
            <Printer className="h-3.5 w-3.5" />Imprimer ({liste.length})
          </Button>
        </CardContent>
      </Card>

      {infos.size === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center text-muted-foreground">
            Aucun candidat. Ajoutez les élèves présentés à cet examen.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Élève</TableHead>
                  <TableHead>Classe</TableHead>
                  <TableHead>Années du cycle</TableHead>
                  <TableHead>Dossier</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {liste.map(i => (
                  <TableRow key={i.candidat.id}>
                    <TableCell>
                      <button className="text-left hover:underline" onClick={() => onOuvrir(i.candidat.id)}>
                        <p className="font-medium">{nomComplet(i)}</p>
                        <p className="text-xs text-muted-foreground">{i.matricule}</p>
                      </button>
                    </TableCell>
                    <TableCell className="text-sm">{i.classe ?? '—'}</TableCell>
                    <TableCell>
                      {cursusLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" /> : <PastillesAnnees lignes={i.lignes} />}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {!cursusLoading && (dossierComplet(i.lignes)
                          ? <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">Complet</Badge>
                          : <Badge variant="outline">À compléter</Badge>)}
                        {i.candidat.dossierFige && <Badge variant="secondary" className="gap-1"><Lock className="h-3 w-3" />Figé</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button variant="ghost" size="icon" title="Ouvrir le dossier" onClick={() => onOuvrir(i.candidat.id)}>
                        <FolderOpen className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" title="Imprimer le dossier" disabled={cursusLoading} onClick={() => setImpression([i])}>
                        <Printer className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" title="Retirer de la session" onClick={() => setARetirer(i)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <AlertDialog open={!!aRetirer} onOpenChange={o => !o && setARetirer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Retirer {aRetirer && nomComplet(aRetirer)} de la session ?</AlertDialogTitle>
            <AlertDialogDescription>
              L'élève n'est plus candidat à {session.nom}. Les notes saisies pour ses années passées sont gardées ; on peut
              le rajouter à tout moment.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={async () => {
              if (!aRetirer) return;
              try { await donnees.retirerCandidat(aRetirer.candidat.id); toast({ title: 'Candidat retiré' }); }
              catch (e) { toast({ title: 'Non retiré', description: (e as Error).message, variant: 'destructive' }); }
              setARetirer(null);
            }}>Retirer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {impression && (
        <ImpressionDossiers
          session={session}
          dossiers={impression.map(i => ({ infos: i, annees: anneesAImprimer(i, donnees.cursus.get(i.candidat.studentProfileId) ?? []) }))}
          onFermer={() => setImpression(null)}
        />
      )}

      {ajout && (
        <AjoutCandidats
          deja={new Set([...infos.values()].map(i => i.candidat.studentProfileId))}
          eleves={students.flatMap(s => {
            const inscription = studentEnrollments.find(e => e.id === s.id);
            return inscription ? [{ eleve: s, studentProfileId: inscription.studentProfileId, classe: classes.find(c => c.id === s.classId)?.name }] : [];
          })}
          onFermer={() => setAjout(false)}
          onAjouter={async liste => {
            await donnees.ajouterCandidats(liste);
            toast({ title: `${liste.length} candidat${liste.length > 1 ? 's' : ''} ajouté${liste.length > 1 ? 's' : ''}` });
            setAjout(false);
          }}
        />
      )}
    </div>
  );
};

const AjoutCandidats = ({ deja, eleves, onFermer, onAjouter }: {
  deja: Set<string>;
  eleves: { eleve: { id: string; firstName: string; lastName: string; studentId: string }; studentProfileId: string; classe?: string }[];
  onFermer: () => void;
  onAjouter: (liste: { studentProfileId: string; studentEnrollmentId: string }[]) => Promise<void>;
}) => {
  const [recherche, setRecherche] = useState('');
  const [coches, setCoches] = useState<Set<string>>(new Set());
  const [enCours, setEnCours] = useState(false);
  const disponibles = eleves
    .filter(e => !deja.has(e.studentProfileId))
    .filter(e => !recherche.trim() || sansAccents(`${e.eleve.lastName} ${e.eleve.firstName} ${e.eleve.studentId} ${e.classe ?? ''}`).includes(sansAccents(recherche.trim())))
    .sort((a, b) => (a.classe ?? '').localeCompare(b.classe ?? '') || a.eleve.lastName.localeCompare(b.eleve.lastName));

  return (
    <Dialog open onOpenChange={o => !o && onFermer()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Ajouter des candidats</DialogTitle>
          <DialogDescription>Élèves inscrits cette année, quelle que soit leur classe (candidat redoublant, autre niveau…).</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input placeholder="Rechercher (nom, matricule, classe)…" value={recherche} onChange={e => setRecherche(e.target.value)} />
          <div className="border rounded-lg max-h-72 overflow-y-auto divide-y">
            {disponibles.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground text-center">Aucun élève à ajouter.</p>
            ) : disponibles.slice(0, 300).map(e => (
              <label key={e.eleve.id} className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-muted/50">
                <Checkbox checked={coches.has(e.eleve.id)} onCheckedChange={() => setCoches(prev => {
                  const n = new Set(prev); if (n.has(e.eleve.id)) n.delete(e.eleve.id); else n.add(e.eleve.id); return n;
                })} />
                <span className="flex-1">{e.eleve.lastName.toUpperCase()} {e.eleve.firstName}</span>
                <span className="text-xs text-muted-foreground">{e.classe ?? 'Sans classe'}</span>
              </label>
            ))}
          </div>
          <Button className="w-full" disabled={coches.size === 0 || enCours} onClick={async () => {
            setEnCours(true);
            try {
              await onAjouter(eleves.filter(e => coches.has(e.eleve.id)).map(e => ({ studentProfileId: e.studentProfileId, studentEnrollmentId: e.eleve.id })));
            } catch (err) {
              toast({ title: 'Non ajoutés', description: (err as Error).message, variant: 'destructive' });
            } finally {
              setEnCours(false);
            }
          }}>
            {enCours && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Ajouter {coches.size || ''}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
