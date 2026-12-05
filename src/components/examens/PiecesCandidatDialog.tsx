import { useEffect, useRef, useState } from 'react';
import { Eye, FileUp, Loader2, Paperclip, X } from 'lucide-react';
import { lienDocument, type SessionExamen } from '@/hooks/useExamensNationaux';
import {
  changerPiece, dateFr, enRetard, etatDossierPieces, etatPiece, LIBELLE_ETAT_DOSSIER, type PieceCandidat,
} from '@/lib/examensPieces';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import { nomComplet, type DonneesSession, type InfosCandidat } from './infosCandidat';

// ═══════════════════════════════════════════════════════════════════════════
// LES PIÈCES D'UN CANDIDAT — comme les pièces d'un dossier des Financements :
// Fournie, Conforme, une remarque, et un fichier si l'école le garde. Un
// fichier est enregistré dès qu'il est déposé ; le reste au clic sur
// « Enregistrer ».
// ═══════════════════════════════════════════════════════════════════════════

const aujourdHui = () => new Date().toISOString().slice(0, 10);

export const PiecesCandidatDialog = ({ session, donnees, infos, onFermer }: {
  session: SessionExamen;
  donnees: DonneesSession;
  infos: InfosCandidat | null;
  onFermer: () => void;
}) => {
  const [pieces, setPieces] = useState<PieceCandidat[]>([]);
  const [enCours, setEnCours] = useState(false);
  const [depot, setDepot] = useState<string | null>(null);
  const champFichier = useRef<HTMLInputElement>(null);
  const cible = useRef<string | null>(null);
  useEffect(() => { if (infos) setPieces(infos.candidat.pieces); }, [infos]);
  if (!infos) return null;

  const exigees = session.reglages.pieces;
  const etat = etatDossierPieces(exigees, pieces);

  /** Un fichier est enregistré tout de suite, avec ce qui est déjà coché. */
  const enregistrerFichier = async (pieceId: string, chemin: string | undefined) => {
    const suite = changerPiece(pieces, pieceId, { fichier: chemin, ...(chemin ? { fournie: true } : {}) });
    const enBase = changerPiece(infos.candidat.pieces, pieceId, { fichier: chemin, ...(chemin ? { fournie: true } : {}) });
    await donnees.modifierPieces([{ candidatId: infos.candidat.id, pieces: enBase }]);
    setPieces(suite);
  };

  const deposer = async (f: File) => {
    const pieceId = cible.current;
    if (!pieceId) return;
    setDepot(pieceId);
    try {
      const chemin = await donnees.deposerFichierPiece(infos.candidat.studentProfileId, pieceId, f);
      await enregistrerFichier(pieceId, chemin);
      toast({ title: 'Fichier déposé' });
    } catch (e) {
      toast({ title: 'Fichier non déposé', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setDepot(null);
    }
  };

  const voir = async (chemin: string) => {
    try { window.open(await lienDocument(chemin), '_blank', 'noopener'); }
    catch (e) { toast({ title: 'Fichier introuvable', description: (e as Error).message, variant: 'destructive' }); }
  };

  const enregistrer = async () => {
    setEnCours(true);
    try {
      // Les fichiers sont déjà en base : on garde ceux-là, pas une copie périmée.
      const final = pieces.map(p => ({ ...p, fichier: infos.candidat.pieces.find(x => x.pieceId === p.pieceId)?.fichier ?? p.fichier }));
      await donnees.modifierPieces([{ candidatId: infos.candidat.id, pieces: final }]);
      toast({ title: 'Pièces enregistrées' });
      onFermer();
    } catch (e) {
      toast({ title: 'Non enregistrées', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setEnCours(false);
    }
  };

  return (
    <Dialog open onOpenChange={o => !o && onFermer()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 flex-wrap">
            Pièces — {nomComplet(infos)}
            <Badge className={etat === 'complet' ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-100' : ''} variant={etat === 'complet' ? 'default' : 'outline'}>
              {LIBELLE_ETAT_DOSSIER[etat]}
            </Badge>
          </DialogTitle>
          <DialogDescription>{infos.classe ?? ''}{infos.matricule ? ` · ${infos.matricule}` : ''} · {session.nom}</DialogDescription>
        </DialogHeader>

        <input ref={champFichier} type="file" className="hidden" accept="application/pdf,image/jpeg,image/png,image/webp"
          onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void deposer(f); }} />

        <div className="space-y-2">
          {exigees.map(p => {
            const courant = pieces.find(x => x.pieceId === p.id) ?? { pieceId: p.id, fournie: false, conforme: false };
            const fichier = infos.candidat.pieces.find(x => x.pieceId === p.id)?.fichier;
            const retard = enRetard(p, etatPiece(pieces, p.id), aujourdHui());
            return (
              <div key={p.id} className="rounded-md border p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="text-sm font-medium">
                    {p.nom}
                    {!p.obligatoire && <span className="text-xs text-muted-foreground font-normal"> · facultative</span>}
                    {p.dateLimite && <span className={`text-xs font-normal ${retard ? 'text-destructive' : 'text-muted-foreground'}`}> · avant le {dateFr(p.dateLimite)}{retard ? ' (en retard)' : ''}</span>}
                  </p>
                  <div className="flex items-center gap-1">
                    {fichier ? (
                      <>
                        <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => voir(fichier)}><Eye className="h-3.5 w-3.5" />Voir</Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7" title="Retirer le fichier"
                          onClick={() => enregistrerFichier(p.id, undefined).catch(e => toast({ title: 'Non retiré', description: (e as Error).message, variant: 'destructive' }))}>
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    ) : (
                      <Button variant={p.fichierAttendu ? 'outline' : 'ghost'} size="sm" className="h-7 gap-1 text-xs" disabled={depot !== null}
                        onClick={() => { cible.current = p.id; champFichier.current?.click(); }}>
                        {depot === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : p.fichierAttendu ? <FileUp className="h-3.5 w-3.5" /> : <Paperclip className="h-3.5 w-3.5" />}
                        {p.fichierAttendu ? 'Déposer le fichier' : 'Joindre'}
                      </Button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <Checkbox checked={courant.fournie} onCheckedChange={v => setPieces(changerPiece(pieces, p.id, { fournie: v === true }))} />Fournie
                  </label>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <Checkbox checked={courant.conforme} onCheckedChange={v => setPieces(changerPiece(pieces, p.id, { conforme: v === true }))} />Conforme
                  </label>
                  <Input className="h-8 text-sm flex-1 min-w-[180px]" placeholder="Remarque (pièce expirée, illisible…)" aria-label={`Remarque sur ${p.nom}`}
                    value={courant.commentaire ?? ''} onChange={e => setPieces(changerPiece(pieces, p.id, { commentaire: e.target.value }))} />
                </div>
              </div>
            );
          })}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onFermer}>Annuler</Button>
          <Button onClick={enregistrer} disabled={enCours}>{enCours && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
