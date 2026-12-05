import { useEffect, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import type { SessionExamen } from '@/hooks/useExamensNationaux';
import { SUGGESTIONS_PIECES, nouvelIdPiece, type PieceExigee } from '@/lib/examensPieces';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import type { DonneesSession } from './infosCandidat';

// ═══════════════════════════════════════════════════════════════════════════
// LA LISTE DES PIÈCES D'UNE SESSION — l'école l'écrit elle-même. Les
// suggestions s'ajoutent en un clic, rien n'est imposé. Retirer une pièce ne
// perd pas ce qui a été coché pour les élèves : la remettre le retrouve.
// ═══════════════════════════════════════════════════════════════════════════

const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export const ListePiecesDialog = ({ session, donnees, ouvert, onFermer }: {
  session: SessionExamen;
  donnees: DonneesSession;
  ouvert: boolean;
  onFermer: () => void;
}) => {
  const [pieces, setPieces] = useState<PieceExigee[]>(session.reglages.pieces);
  const [nouvelle, setNouvelle] = useState('');
  const [enCours, setEnCours] = useState(false);
  useEffect(() => { if (ouvert) setPieces(session.reglages.pieces); }, [ouvert, session.reglages.pieces]);

  const existe = (nom: string) => pieces.some(p => sansAccents(p.nom) === sansAccents(nom));
  const ajouter = (nom: string) => {
    const n = nom.trim();
    if (!n || existe(n)) return;
    setPieces(prev => [...prev, { id: nouvelIdPiece(), nom: n, obligatoire: true, fichierAttendu: false }]);
    setNouvelle('');
  };
  const changer = (id: string, patch: Partial<PieceExigee>) =>
    setPieces(prev => prev.map(p => (p.id === id ? { ...p, ...patch } : p)));

  const enregistrer = async () => {
    const vides = pieces.filter(p => !p.nom.trim());
    if (vides.length) { toast({ title: 'Une pièce n\'a pas de nom', variant: 'destructive' }); return; }
    setEnCours(true);
    try {
      await donnees.modifierReglages({ ...session.reglages, pieces: pieces.map(p => ({ ...p, nom: p.nom.trim(), dateLimite: p.dateLimite || undefined })) });
      toast({ title: 'Liste des pièces enregistrée', description: `${pieces.length} pièce${pieces.length > 1 ? 's' : ''}.` });
      onFermer();
    } catch (e) {
      toast({ title: 'Non enregistrée', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setEnCours(false);
    }
  };

  const suggestions = SUGGESTIONS_PIECES.filter(s => !existe(s));

  return (
    <Dialog open={ouvert} onOpenChange={o => !o && onFermer()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pièces à fournir — {session.nom}</DialogTitle>
          <DialogDescription>
            La liste que vous demandez aux candidats. Une pièce facultative ne rend jamais un dossier incomplet.
          </DialogDescription>
        </DialogHeader>

        {pieces.length === 0 ? (
          <p className="text-sm text-muted-foreground py-2">Aucune pièce pour l'instant. Ajoutez-en ci-dessous.</p>
        ) : (
          <div className="rounded-md border divide-y">
            <div className="hidden md:grid grid-cols-[1fr_110px_120px_150px_36px] gap-2 px-3 py-2 text-xs font-medium text-muted-foreground bg-muted/40">
              <span>Pièce</span><span>Obligatoire</span><span>Fichier attendu</span><span>Date limite</span><span />
            </div>
            {pieces.map(p => (
              <div key={p.id} className="grid grid-cols-2 md:grid-cols-[1fr_110px_120px_150px_36px] gap-2 px-3 py-2 items-center">
                <Input className="h-8 col-span-2 md:col-span-1" value={p.nom} aria-label="Nom de la pièce"
                  onChange={e => changer(p.id, { nom: e.target.value })} />
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <Checkbox checked={p.obligatoire} onCheckedChange={v => changer(p.id, { obligatoire: v === true })} />
                  <span className="md:hidden">Obligatoire</span><span className="hidden md:inline">Oui</span>
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <Checkbox checked={p.fichierAttendu} onCheckedChange={v => changer(p.id, { fichierAttendu: v === true })} />
                  <span className="md:hidden">Fichier attendu</span><span className="hidden md:inline">Oui</span>
                </label>
                <Input type="date" className="h-8" value={p.dateLimite ?? ''} aria-label={`Date limite pour ${p.nom}`}
                  onChange={e => changer(p.id, { dateLimite: e.target.value || undefined })} />
                <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" title="Retirer de la liste"
                  onClick={() => setPieces(prev => prev.filter(x => x.id !== p.id))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2">
          <div className="flex gap-2">
            <Input placeholder="Autre pièce (ex. : relevé de notes du BFEM)…" value={nouvelle}
              onChange={e => setNouvelle(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); ajouter(nouvelle); } }} />
            <Button variant="outline" className="gap-2" onClick={() => ajouter(nouvelle)} disabled={!nouvelle.trim() || existe(nouvelle)}>
              <Plus className="h-4 w-4" />Ajouter
            </Button>
          </div>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground">Souvent demandées :</span>
              {suggestions.map(s => (
                <Button key={s} variant="secondary" size="sm" className="h-7 text-xs gap-1" onClick={() => ajouter(s)}>
                  <Plus className="h-3 w-3" />{s}
                </Button>
              ))}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onFermer}>Annuler</Button>
          <Button onClick={enregistrer} disabled={enCours}>
            {enCours && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Enregistrer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
