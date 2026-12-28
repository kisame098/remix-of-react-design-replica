import { useMemo, useState } from 'react';
import {
  Check, ChevronDown, ClipboardList, Clock, FileText, ListChecks, Paperclip, Printer, Search, Settings2,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import type { SessionExamen } from '@/hooks/useExamensNationaux';
import { infosEcole } from '@/lib/documentsEcole';
import {
  LIBELLE_ETAT_DOSSIER, dateFr, enRetard, etatDossierPieces, etatPiece, etatSuivant, manquesPieces, mettreEtat,
  type EtatDossierPieces, type EtatPiece, type PieceExigee,
} from '@/lib/examensPieces';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { DocumentDialog } from '@/components/documents/DocumentDialog';
import { toast } from '@/hooks/use-toast';
import { ListePiecesDialog } from './ListePiecesDialog';
import { PiecesCandidatDialog } from './PiecesCandidatDialog';
import { nomComplet, type DonneesSession, type InfosCandidat } from './infosCandidat';

// ═══════════════════════════════════════════════════════════════════════════
// PIÈCES À FOURNIR — le suivi de la session. Un tableau élèves × pièces : un
// clic sur une case la fait passer de manquante à fournie, puis conforme.
// Chaque colonne a son menu pour cocher d'un coup tous les élèves AFFICHÉS
// (« toute la Tle L2 a rendu ses photos » : filtrer la classe, puis un clic).
// La liste des pièces se règle ici même (bouton « Liste des pièces »).
// ═══════════════════════════════════════════════════════════════════════════

const TOUTES = '__toutes__';
const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const aujourdHui = () => new Date().toISOString().slice(0, 10);

const STYLE_CASE: Record<EtatPiece, string> = {
  manquante: 'border-dashed text-muted-foreground hover:bg-muted',
  fournie: 'bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100',
  conforme: 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100',
};
const TITRE_CASE: Record<EtatPiece, string> = {
  manquante: 'Manquante — cliquer : fournie',
  fournie: 'Fournie, à vérifier — cliquer : conforme',
  conforme: 'Conforme — cliquer : remettre à manquante',
};

const IconeCase = ({ etat }: { etat: EtatPiece }) =>
  etat === 'conforme' ? <Check className="h-4 w-4" /> : etat === 'fournie' ? <Clock className="h-3.5 w-3.5" /> : <span className="h-1.5 w-1.5 rounded-full bg-current opacity-40" />;

const BadgeEtat = ({ etat }: { etat: EtatDossierPieces }) =>
  etat === 'complet'
    ? <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">Complet</Badge>
    : etat === 'incomplet'
      ? <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">Incomplet</Badge>
      : <Badge variant="outline">Rien fourni</Badge>;

export const PiecesAFournir = ({ session, infos, donnees }: {
  session: SessionExamen;
  infos: Map<string, InfosCandidat>;
  donnees: DonneesSession;
}) => {
  const { school } = useAuth();
  const exigees = session.reglages.pieces;
  const [recherche, setRecherche] = useState('');
  const [classe, setClasse] = useState(TOUTES);
  const [filtreEtat, setFiltreEtat] = useState<EtatDossierPieces | 'tous'>('tous');
  const [pieceManquante, setPieceManquante] = useState(TOUTES);
  const [reglage, setReglage] = useState(false);
  const [ouvert, setOuvert] = useState<InfosCandidat | null>(null);
  const [impression, setImpression] = useState<'liste' | 'fiches' | null>(null);

  const tous = useMemo(() => [...infos.values()]
    .sort((a, b) => (a.classe ?? '').localeCompare(b.classe ?? '') || nomComplet(a).localeCompare(nomComplet(b))), [infos]);
  const etatDe = (i: InfosCandidat) => etatDossierPieces(exigees, i.candidat.pieces);

  const liste = tous
    .filter(i => classe === TOUTES || i.classId === classe)
    .filter(i => !recherche.trim() || sansAccents(`${i.nom} ${i.prenoms} ${i.matricule}`).includes(sansAccents(recherche.trim())))
    .filter(i => filtreEtat === 'tous' || etatDe(i) === filtreEtat)
    .filter(i => pieceManquante === TOUTES || etatPiece(i.candidat.pieces, pieceManquante) !== 'conforme');

  const compteurs = useMemo(() => {
    const c: Record<EtatDossierPieces, number> = { complet: 0, incomplet: 0, rien: 0 };
    for (const i of tous) c[etatDossierPieces(exigees, i.candidat.pieces)]++;
    return c;
  }, [tous, exigees]);

  const classes = useMemo(() => {
    const m = new Map<string, string>();
    for (const i of tous) if (i.classId) m.set(i.classId, i.classe ?? '');
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [tous]);

  const enregistrer = async (lignes: { candidatId: string; pieces: InfosCandidat['candidat']['pieces'] }[], message?: string) => {
    try {
      await donnees.modifierPieces(lignes);
      if (message) toast({ title: message });
    } catch (e) {
      toast({ title: 'Non enregistré', description: (e as Error).message, variant: 'destructive' });
    }
  };

  const cliquerCase = (i: InfosCandidat, p: PieceExigee) =>
    enregistrer([{ candidatId: i.candidat.id, pieces: mettreEtat(i.candidat.pieces, p.id, etatSuivant(etatPiece(i.candidat.pieces, p.id))) }]);

  const enMasse = (p: PieceExigee, e: EtatPiece) => {
    const lignes = liste
      .filter(i => etatPiece(i.candidat.pieces, p.id) !== e)
      .map(i => ({ candidatId: i.candidat.id, pieces: mettreEtat(i.candidat.pieces, p.id, e) }));
    if (lignes.length === 0) { toast({ title: 'Rien à changer', description: 'Tous les élèves affichés sont déjà dans cet état.' }); return; }
    void enregistrer(lignes, `${p.nom} : ${lignes.length} élève${lignes.length > 1 ? 's' : ''} mis à jour.`);
  };

  // Ce qu'on imprime : les élèves affichés à qui il manque quelque chose.
  const aRelancer = liste
    .map(i => ({ i, manques: manquesPieces(exigees, i.candidat.pieces) }))
    .filter(x => x.manques.length > 0);

  const carte = (etat: EtatDossierPieces, icone: React.ReactNode) => (
    <button
      className={`rounded-lg border p-3 text-left transition-colors ${filtreEtat === etat ? 'border-primary bg-primary/5' : 'hover:bg-muted/50'}`}
      onClick={() => setFiltreEtat(f => (f === etat ? 'tous' : etat))}
    >
      <div className="flex items-center gap-2 text-sm text-muted-foreground">{icone}{LIBELLE_ETAT_DOSSIER[etat]}</div>
      <p className="text-2xl font-semibold text-foreground">{compteurs[etat]}</p>
    </button>
  );

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Pièces à fournir</h2>
          <p className="text-sm text-muted-foreground">
            Cliquez sur une case : manquante → fournie → conforme. Le menu d'une colonne coche tous les élèves affichés.
          </p>
        </div>
        <div className="flex gap-2" data-guide="pieces:actions">
          <Button variant="outline" size="sm" className="gap-2" onClick={() => setReglage(true)}>
            <Settings2 className="h-3.5 w-3.5" />Liste des pièces
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" className="gap-2" disabled={exigees.length === 0}>
                <Printer className="h-3.5 w-3.5" />Relances<ChevronDown className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                {aRelancer.length} élève{aRelancer.length > 1 ? 's' : ''} affiché{aRelancer.length > 1 ? 's' : ''} à relancer
              </DropdownMenuLabel>
              <DropdownMenuItem disabled={aRelancer.length === 0} onClick={() => setImpression('liste')}>
                <ListChecks className="h-4 w-4 mr-2" />Liste des pièces manquantes (par classe)
              </DropdownMenuItem>
              <DropdownMenuItem disabled={aRelancer.length === 0} onClick={() => setImpression('fiches')}>
                <FileText className="h-4 w-4 mr-2" />Fiches aux parents (2 par feuille)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {exigees.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center space-y-3">
            <ClipboardList className="h-8 w-8 mx-auto text-muted-foreground" />
            <p className="text-muted-foreground">Aucune pièce demandée pour {session.nom}.</p>
            <Button onClick={() => setReglage(true)}>Établir la liste des pièces</Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3 max-w-xl">
            {carte('complet', <Check className="h-4 w-4 text-emerald-600" />)}
            {carte('incomplet', <Clock className="h-4 w-4 text-amber-600" />)}
            {carte('rien', <span className="h-2 w-2 rounded-full bg-muted-foreground/50" />)}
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
                  {classes.map(([id, nom]) => <SelectItem key={id} value={id}>{nom}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={pieceManquante} onValueChange={setPieceManquante}>
                <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TOUTES}>Toutes les pièces</SelectItem>
                  {exigees.map(p => <SelectItem key={p.id} value={p.id}>Sans « {p.nom} »</SelectItem>)}
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          {tous.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-12 text-center text-muted-foreground">Aucun candidat dans cette session.</CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-[190px]">Élève</TableHead>
                      {exigees.map(p => (
                        <TableHead key={p.id} className="text-center min-w-[96px]">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button className="inline-flex flex-col items-center gap-0.5 rounded px-1.5 py-1 hover:bg-muted text-xs font-medium leading-tight">
                                <span className="flex items-center gap-1">{p.nom}<ChevronDown className="h-3 w-3 flex-shrink-0" /></span>
                                {(p.dateLimite || !p.obligatoire) && (
                                  <span className={`font-normal ${p.dateLimite && p.dateLimite < aujourdHui() ? 'text-destructive' : 'text-muted-foreground'}`}>
                                    {!p.obligatoire ? 'facultative' : ''}{!p.obligatoire && p.dateLimite ? ' · ' : ''}{p.dateLimite ? `avant le ${dateFr(p.dateLimite)}` : ''}
                                  </span>
                                )}
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent>
                              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                                Pour les {liste.length} élève{liste.length > 1 ? 's' : ''} affiché{liste.length > 1 ? 's' : ''}
                              </DropdownMenuLabel>
                              <DropdownMenuItem onClick={() => enMasse(p, 'fournie')}><Clock className="h-4 w-4 mr-2" />Marquer « fournie »</DropdownMenuItem>
                              <DropdownMenuItem onClick={() => enMasse(p, 'conforme')}><Check className="h-4 w-4 mr-2" />Marquer « conforme »</DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onClick={() => enMasse(p, 'manquante')}>Remettre à « manquante »</DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableHead>
                      ))}
                      <TableHead>État</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {liste.map(i => (
                      <TableRow key={i.candidat.id}>
                        <TableCell>
                          <button className="text-left hover:underline" onClick={() => setOuvert(i)}>
                            <p className="font-medium">{nomComplet(i)}</p>
                            <p className="text-xs text-muted-foreground">{i.classe ?? '—'}{i.matricule ? ` · ${i.matricule}` : ''}</p>
                          </button>
                        </TableCell>
                        {exigees.map(p => {
                          const e = etatPiece(i.candidat.pieces, p.id);
                          const info = i.candidat.pieces.find(x => x.pieceId === p.id);
                          const retard = enRetard(p, e, aujourdHui());
                          return (
                            <TableCell key={p.id} className="text-center">
                              <button
                                aria-label={`${p.nom} — ${nomComplet(i)} : ${e}`}
                                title={`${TITRE_CASE[e]}${info?.commentaire ? `\nRemarque : ${info.commentaire}` : ''}`}
                                className={`relative inline-flex h-8 w-8 items-center justify-center rounded-md border ${STYLE_CASE[e]} ${retard ? 'border-destructive text-destructive' : ''}`}
                                onClick={() => void cliquerCase(i, p)}
                              >
                                <IconeCase etat={e} />
                                {info?.fichier && <Paperclip className="absolute -top-1 -right-1 h-3 w-3 text-foreground" />}
                              </button>
                            </TableCell>
                          );
                        })}
                        <TableCell><BadgeEtat etat={etatDe(i)} /></TableCell>
                      </TableRow>
                    ))}
                    {liste.length === 0 && (
                      <TableRow><TableCell colSpan={exigees.length + 2} className="text-center text-muted-foreground py-8">Aucun élève ne correspond aux filtres.</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
          <p className="text-xs text-muted-foreground">
            Fichiers et remarques : cliquez sur le nom d'un élève. Une case rouge est en retard sur sa date limite.
          </p>
        </>
      )}

      <ListePiecesDialog session={session} donnees={donnees} ouvert={reglage} onFermer={() => setReglage(false)} />
      <PiecesCandidatDialog session={session} donnees={donnees}
        infos={ouvert ? infos.get(ouvert.candidat.id) ?? null : null} onFermer={() => setOuvert(null)} />
      {impression && (
        <DocumentDialog
          ouvert
          onFermer={() => setImpression(null)}
          titre={impression === 'liste' ? 'Pièces manquantes' : 'Fiches aux parents'}
          description={`${aRelancer.length} élève${aRelancer.length > 1 ? 's' : ''} (parmi ceux affichés) à qui il manque au moins une pièce.`}
          nomFichier={impression === 'liste' ? 'Pieces_manquantes' : 'Rappel_pieces'}
          generer={async () => {
            const { genererRelancesPiecesPdf } = await import('@/lib/piecesManquantesPdf');
            return genererRelancesPiecesPdf({
              ecole: infosEcole(school),
              session: { nom: session.nom },
              mode: impression,
              candidats: aRelancer.map(({ i, manques }) => ({ nom: i.nom, prenoms: i.prenoms, matricule: i.matricule, classe: i.classe, manques })),
            });
          }}
        />
      )}
    </div>
  );
};
