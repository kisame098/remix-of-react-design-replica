import { useEffect, useRef, useState } from 'react';
import { ListPlus, Loader2, Plus, Trash2 } from 'lucide-react';
import {
  depuisBrouillon, moyennesDeduites, decisionProposee, formatNote, redimensionnerPeriodes, versBrouillon,
  type AnneeCursus, type BrouillonAnnee,
} from '@/lib/examens';
import type { ProgrammeCursus } from '@/lib/examensProgramme';
import { ADMIS, REDOUBLE } from '@/lib/decisionPassage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';

// ═══════════════════════════════════════════════════════════════════════════
// SAISIR / CORRIGER UNE ANNÉE DU LIVRET — une fenêtre, un sujet : l'année.
// Les moyennes et la décision laissées vides se déduisent des notes (elles
// s'affichent en gris dans la case) ; une valeur tapée l'emporte toujours.
//
// Deux formes, le même tableau : une fenêtre (fiche du candidat, bouton
// Enregistrer), ou intégré à une page (Dossiers scolaires, élève par élève),
// enregistré tout seul 800 ms après la dernière frappe, comme les notes.
// ═══════════════════════════════════════════════════════════════════════════

const SANS_DECISION = '__aucune__';

export type EtatEnregistrement = 'idle' | 'saving' | 'saved' | 'error' | 'invalide';

export const EditeurAnnee = ({ titre, description, annee, programmes, seuil, onEnregistrer, onFermer, enLigne, onEtat }: {
  titre?: string;
  description?: string;
  annee: AnneeCursus;
  /** Programmes du Cursus pour ce niveau : pour reprendre leurs matières. */
  programmes: ProgrammeCursus[];
  /** Moyenne de passage du cycle (Paramètres → Scolarité). */
  seuil: number;
  onEnregistrer: (annee: AnneeCursus) => Promise<void>;
  onFermer?: () => void;
  /** Intégré à la page, enregistrement automatique. */
  enLigne?: boolean;
  onEtat?: (e: EtatEnregistrement) => void;
}) => {
  const [b, setB] = useState<BrouillonAnnee>(() => versBrouillon(annee));
  const [enCours, setEnCours] = useState(false);

  // ─── Enregistrement automatique (forme intégrée) ──────────────────────────
  const envoye = useRef(JSON.stringify(b));
  const dernier = useRef(b);
  dernier.current = b;
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rappels = useRef({ onEnregistrer, onEtat, annee, seuil });
  rappels.current = { onEnregistrer, onEtat, annee, seuil };
  const enregistrerSeul = async (brouillon: BrouillonAnnee) => {
    const { onEnregistrer: ecrire, onEtat: etat, annee: base, seuil: s } = rappels.current;
    const r = depuisBrouillon(brouillon, base);
    if (!r.annee) { etat?.('invalide'); return; }
    const d = moyennesDeduites(r.annee);
    const finale = r.annee.decision ? r.annee : { ...r.annee, decision: decisionProposee(d.annuelle, s) };
    try {
      await ecrire(finale);
      envoye.current = JSON.stringify(brouillon);
      etat?.('saved');
    } catch (e) {
      etat?.('error');
      toast({ title: 'Erreur de sauvegarde', description: (e as Error).message, variant: 'destructive' });
    }
  };
  useEffect(() => {
    if (!enLigne || JSON.stringify(b) === envoye.current) return;
    if (minuteur.current) clearTimeout(minuteur.current);
    rappels.current.onEtat?.('saving');
    minuteur.current = setTimeout(() => { minuteur.current = null; void enregistrerSeul(dernier.current); }, 800);
  }, [b, enLigne]);
  // En changeant d'élève : ce qui attend part tout de suite.
  useEffect(() => () => {
    if (minuteur.current) { clearTimeout(minuteur.current); void enregistrerSeul(dernier.current); }
  }, []);

  const maj = (f: (x: BrouillonAnnee) => void) => setB(prev => { const n = structuredClone(prev); f(n); return n; });

  // Ce qui se déduit du formulaire tel qu'il est, pour l'afficher en gris.
  const relu = depuisBrouillon(b, annee);
  const deduites = relu.annee ? moyennesDeduites(relu.annee) : null;
  const decisionAuto = deduites ? decisionProposee(deduites.annuelle, seuil) : undefined;

  const changerPeriodes = (n: number) => {
    const r = depuisBrouillon(b, annee);
    if (r.annee) setB(versBrouillon(redimensionnerPeriodes(r.annee, n)));
    else toast({ title: 'Corrigez d\'abord les cases signalées', description: r.erreurs.slice(0, 3).join(' · '), variant: 'destructive' });
  };

  const reprendreProgramme = (cle: string) => {
    const p = programmes.find(x => x.cle === cle);
    if (!p) return;
    maj(x => {
      const presentes = new Set(x.matieres.map(m => m.matiere.trim().toLowerCase()));
      for (const m of p.matieres) {
        if (presentes.has(m.matiere.toLowerCase())) continue;
        x.matieres.push({
          matiere: m.matiere, coefficient: m.coefficient === null ? '' : String(m.coefficient).replace('.', ','),
          notes: Array.from({ length: x.nbPeriodes }, () => ({ note: '', rang: '' })), appreciation: '', professeur: '',
        });
      }
      if (!x.serie && p.serie) x.serie = p.serie;
    });
  };

  const enregistrer = async () => {
    const r = depuisBrouillon(b, annee);
    if (!r.annee) {
      toast({ title: 'À corriger', description: r.erreurs.slice(0, 4).join(' · ') + (r.erreurs.length > 4 ? ` (+${r.erreurs.length - 4})` : ''), variant: 'destructive' });
      return;
    }
    // La décision laissée vide prend celle que donne la moyenne.
    const finale = r.annee.decision ? r.annee : { ...r.annee, decision: decisionAuto };
    setEnCours(true);
    try {
      await onEnregistrer(finale);
      onFermer?.();
    } catch (e) {
      toast({ title: 'Non enregistrée', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setEnCours(false);
    }
  };

  const P = Array.from({ length: b.nbPeriodes }, (_, i) => i);
  const nomP = (i: number) => (b.nbPeriodes === 3 ? `Trim. ${i + 1}` : `Sem. ${i + 1}`);

  const corps = (
      <>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <div className="space-y-1.5">
            <Label>Année scolaire</Label>
            <Input value={b.anneeScolaire} placeholder="2025-2026" disabled={!!annee.id || annee.reprisSenclass}
              onChange={e => maj(x => { x.anneeScolaire = e.target.value; })} />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label>Établissement</Label>
            <Input value={b.etablissement} placeholder="Vide = notre école" onChange={e => maj(x => { x.etablissement = e.target.value; })} />
          </div>
          <div className="space-y-1.5">
            <Label>Classe</Label>
            <Input value={b.classe} placeholder="2nde L" onChange={e => maj(x => { x.classe = e.target.value; })} />
          </div>
          <div className="space-y-1.5">
            <Label>Effectif</Label>
            <Input value={b.effectif} inputMode="numeric" onChange={e => maj(x => { x.effectif = e.target.value; })} />
          </div>
          <div className="space-y-1.5">
            <Label>Périodes</Label>
            <Select value={String(b.nbPeriodes)} onValueChange={v => changerPeriodes(Number(v))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="2">2 semestres</SelectItem>
                <SelectItem value="3">3 trimestres</SelectItem>
                <SelectItem value="1">Année seule</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 flex-wrap pt-2">
          <p className="text-sm font-medium">Disciplines</p>
          {programmes.length > 0 && (
            <Select value="" onValueChange={reprendreProgramme}>
              <SelectTrigger className="w-72 h-8 text-xs"><ListPlus className="h-3.5 w-3.5 mr-1" /><SelectValue placeholder="Ajouter les matières du Cursus…" /></SelectTrigger>
              <SelectContent>
                {programmes.map(p => <SelectItem key={p.cle} value={p.cle}>{p.libelle}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="border rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="text-left font-medium p-2 min-w-[150px]">Discipline</th>
                <th className="font-medium p-2 w-16">Coef</th>
                {P.map(i => <th key={i} className="font-medium p-2" colSpan={2}>{nomP(i)} <span className="text-muted-foreground font-normal">note · rang</span></th>)}
                <th className="text-left font-medium p-2 min-w-[160px]">Appréciation</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {b.matieres.map((m, im) => (
                <tr key={im} className="border-t">
                  <td className="p-1.5"><Input className="h-8" value={m.matiere} onChange={e => maj(x => { x.matieres[im].matiere = e.target.value; })} /></td>
                  <td className="p-1.5"><Input className="h-8 w-14 text-center" value={m.coefficient} onChange={e => maj(x => { x.matieres[im].coefficient = e.target.value; })} /></td>
                  {P.map(i => [
                    <td key={`n${i}`} className="p-1.5"><Input className="h-8 w-16 text-center" inputMode="decimal" value={m.notes[i]?.note ?? ''} onChange={e => maj(x => { x.matieres[im].notes[i].note = e.target.value; })} /></td>,
                    <td key={`r${i}`} className="p-1.5"><Input className="h-8 w-12 text-center" inputMode="numeric" value={m.notes[i]?.rang ?? ''} onChange={e => maj(x => { x.matieres[im].notes[i].rang = e.target.value; })} /></td>,
                  ])}
                  <td className="p-1.5"><Input className="h-8" value={m.appreciation} onChange={e => maj(x => { x.matieres[im].appreciation = e.target.value; })} /></td>
                  <td className="p-1.5">
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" title="Retirer cette discipline"
                      onClick={() => maj(x => { x.matieres.splice(im, 1); })}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </td>
                </tr>
              ))}
              <tr className="border-t bg-muted/20">
                <td className="p-2 font-medium" colSpan={2}>Moyenne générale · rang</td>
                {P.map(i => [
                  <td key={`pm${i}`} className="p-1.5"><Input className="h-8 w-16 text-center font-medium" inputMode="decimal" value={b.periodes[i]?.moyenne ?? ''}
                    placeholder={formatNote(deduites?.periodes[i])} onChange={e => maj(x => { x.periodes[i].moyenne = e.target.value; })} /></td>,
                  <td key={`pr${i}`} className="p-1.5"><Input className="h-8 w-12 text-center" inputMode="numeric" value={b.periodes[i]?.rang ?? ''}
                    onChange={e => maj(x => { x.periodes[i].rang = e.target.value; })} /></td>,
                ])}
                <td colSpan={2} />
              </tr>
            </tbody>
          </table>
        </div>
        <Button variant="outline" size="sm" className="gap-1.5 w-fit" onClick={() => maj(x => {
          x.matieres.push({ matiere: '', coefficient: '', notes: Array.from({ length: x.nbPeriodes }, () => ({ note: '', rang: '' })), appreciation: '', professeur: '' });
        })}><Plus className="h-3.5 w-3.5" />Ajouter une discipline</Button>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2">
          <div className="space-y-1.5">
            <Label>Moyenne annuelle</Label>
            <Input value={b.moyenneAnnuelle} inputMode="decimal" placeholder={formatNote(deduites?.annuelle)} onChange={e => maj(x => { x.moyenneAnnuelle = e.target.value; })} />
          </div>
          <div className="space-y-1.5">
            <Label>Rang annuel</Label>
            <Input value={b.rangAnnuel} inputMode="numeric" onChange={e => maj(x => { x.rangAnnuel = e.target.value; })} />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label>Décision du conseil</Label>
            <Select value={b.decision || SANS_DECISION} onValueChange={v => maj(x => { x.decision = v === SANS_DECISION ? '' : v; })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={SANS_DECISION}>{decisionAuto ? `Selon la moyenne (${decisionAuto})` : 'Non renseignée'}</SelectItem>
                <SelectItem value={ADMIS}>{ADMIS}</SelectItem>
                <SelectItem value={REDOUBLE}>{REDOUBLE}</SelectItem>
                <SelectItem value="Exclusion">Exclusion</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Avis du professeur principal (facultatif)</Label>
          <Textarea rows={2} value={b.avis} onChange={e => maj(x => { x.avis = e.target.value; })} />
        </div>

        {relu.erreurs.length > 0 && (
          <p className="text-xs text-destructive">{relu.erreurs.slice(0, 3).join(' · ')}{relu.erreurs.length > 3 ? ` (+${relu.erreurs.length - 3})` : ''}</p>
        )}
        <p className="text-xs text-muted-foreground">
          Saisie minimale acceptée : la moyenne annuelle seule suffit. Les cases grises sont calculées depuis les notes ; tapez une
          valeur pour reprendre celle du livret.
        </p>
      </>
  );

  if (enLigne) return <div className="space-y-4">{corps}</div>;

  return (
    <Dialog open onOpenChange={o => !o && onFermer?.()}>
      <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{titre}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {corps}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onFermer?.()}>Annuler</Button>
          <Button onClick={enregistrer} disabled={enCours}>{enCours && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Enregistrer</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
