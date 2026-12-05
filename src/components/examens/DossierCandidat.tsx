import { useRef, useState } from 'react';
import { Eye, FileUp, Loader2, Lock, LockOpen, Paperclip, Pencil, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useSchool } from '@/contexts/SchoolContext';
import { lienDocument, type SessionExamen } from '@/hooks/useExamensNationaux';
import {
  LIBELLE_SOURCE, NIVEAU_EXAMEN, anneeScolaireDuNiveau, anneeVide, dossierComplet, formatNote,
  libellePeriode, lignesDossier, moyennesDeduites, type AnneeCursus, type LigneDossier, matiereRenseignee,
} from '@/lib/examens';
import { programmeProbable, programmesDuNiveau } from '@/lib/examensProgramme';
import { cycleDuNiveau, lireConfigScolarite } from '@/lib/configScolarite';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from '@/hooks/use-toast';
import { EditeurAnnee } from './EditeurAnnee';
import { ImpressionDossiers } from './communs';
import { nomComplet, type DonneesSession, type InfosCandidat } from './infosCandidat';

// ═══════════════════════════════════════════════════════════════════════════
// LE DOSSIER D'UN CANDIDAT — une ligne par année du cycle, avec sa source.
// Saisir, corriger, joindre un document, imprimer, figer pour le dépôt.
// ═══════════════════════════════════════════════════════════════════════════

const COULEUR_SOURCE: Record<AnneeCursus['source'], string> = {
  senclass: 'bg-primary/10 text-primary',
  senclass_calcule: 'bg-amber-100 text-amber-800',
  saisie: 'bg-emerald-100 text-emerald-800',
  depot: 'bg-sky-100 text-sky-800',
};

export const DossierCandidat = ({ session, infos, annees, donnees, onFermer }: {
  session: SessionExamen;
  infos: InfosCandidat;
  annees: AnneeCursus[];
  donnees: DonneesSession;
  onFermer: () => void;
}) => {
  const { school } = useAuth();
  const ecole = useSchool();
  const lignes = lignesDossier(session.type, annees);
  const profil = infos.candidat.studentProfileId;
  const [edition, setEdition] = useState<{ annee: AnneeCursus; titre: string } | null>(null);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [aSupprimer, setASupprimer] = useState<AnneeCursus | null>(null);
  const [impression, setImpression] = useState(false);
  const [enCours, setEnCours] = useState<string | null>(null);
  const fichier = useRef<HTMLInputElement>(null);
  const [depotPour, setDepotPour] = useState<LigneDossier | null>(null);

  const config = lireConfigScolarite(school?.settings);
  const seuilDe = (niveau: string) => { const c = cycleDuNiveau(niveau); return c ? config[c].seuil : 10; };
  const periodesDe = (niveau: string) => { const c = cycleDuNiveau(niveau); return c ? config[c].periodes : 2; };

  const anneeScolaireDe = (niveau: string) => anneeScolaireDuNiveau(session.type, session.anneeScolaire, niveau);

  const programmes = (niveau: string) => programmesDuNiveau(ecole, niveau);

  const saisir = (l: LigneDossier) => {
    if (l.annee && l.annee.source !== 'depot') {
      const corrige = l.annee.source !== 'saisie';
      setEdition({
        annee: corrige ? { ...l.annee, source: 'saisie', reprisSenclass: true } : l.annee,
        titre: `${corrige ? 'Corriger' : 'Modifier'} l'année de ${l.niveau} — ${nomComplet(infos)}`,
      });
      return;
    }
    const p = programmeProbable(programmes(l.niveau), infos.serie);
    const base = anneeVide({
      anneeScolaire: l.annee?.anneeScolaire ?? anneeScolaireDe(l.niveau), niveau: l.niveau, nbPeriodes: periodesDe(l.niveau),
      matieres: p?.matieres, serie: p?.serie,
    });
    setEdition({ annee: { ...base, id: l.annee?.id, document: l.annee?.document }, titre: `Saisir l'année de ${l.niveau} — ${nomComplet(infos)}` });
  };

  const deposer = async (f: File) => {
    const l = depotPour;
    if (!l) return;
    setEnCours(l.niveau);
    try {
      const anneeScolaire = l.annee?.anneeScolaire ?? anneeScolaireDe(l.niveau);
      const chemin = await donnees.deposerDocument(profil, anneeScolaire, f);
      // Année saisie : on lui joint le document. Année SenClass ou absente : une
      // ligne sans note, qui ne fait que porter le document.
      const base = l.annee?.source === 'saisie' || l.annee?.source === 'depot'
        ? l.annee
        : { ...anneeVide({ anneeScolaire, niveau: l.niveau, nbPeriodes: periodesDe(l.niveau) }), id: l.annee?.id };
      await donnees.enregistrerAnnee(profil, { ...base, document: chemin });
      await donnees.rechargerEleve(profil);
      toast({ title: 'Document joint', description: `Année de ${l.niveau}.` });
    } catch (e) {
      toast({ title: 'Document non joint', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setEnCours(null);
      setDepotPour(null);
    }
  };

  const voirDocument = async (chemin: string) => {
    try { window.open(await lienDocument(chemin), '_blank', 'noopener'); }
    catch (e) { toast({ title: 'Document introuvable', description: (e as Error).message, variant: 'destructive' }); }
  };

  const figer = async (oui: boolean) => {
    setEnCours('figer');
    try {
      await donnees.figerDossier(infos.candidat.id, oui ? { annees } : null);
      toast({ title: oui ? 'Dossier figé' : 'Dossier défigé', description: oui
        ? 'C\'est cette version qui s\'imprime désormais, même si une note change.'
        : 'Le dossier suit de nouveau les notes à jour.' });
    } catch (e) {
      toast({ title: 'Impossible', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setEnCours(null);
    }
  };

  const fige = infos.candidat.dossierFige;

  return (
    <>
      <Dialog open onOpenChange={o => !o && onFermer()}>
        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Dossier scolaire — {nomComplet(infos)}</DialogTitle>
            <DialogDescription>
              {infos.matricule}{infos.classe ? ` · ${infos.classe}` : ''}{infos.serie ? ` · série ${infos.serie}` : ''} ·
              {dossierComplet(lignes) ? ' dossier complet' : ' dossier à compléter'}
            </DialogDescription>
          </DialogHeader>

          {fige && (
            <div className="rounded-lg border bg-muted/40 p-3 text-sm flex items-start gap-3">
              <Lock className="h-4 w-4 mt-0.5 text-muted-foreground flex-shrink-0" />
              <p className="flex-1">
                Dossier figé le {new Date(infos.candidat.figeLe!).toLocaleDateString('fr-FR')}{infos.candidat.figePar ? ` par ${infos.candidat.figePar}` : ''} :
                l'impression reprend la version déposée. Les corrections ci-dessous ne s'y verront qu'après l'avoir défigé.
              </p>
            </div>
          )}

          <div className="space-y-3">
            {lignes.map(l => {
              const a = l.annee;
              const moy = a ? moyennesDeduites(a) : null;
              const cle = `${l.niveau}`;
              return (
                <div key={l.niveau} className="border rounded-xl p-4">
                  <div className="flex items-start gap-4 flex-wrap">
                    <div className="w-14 flex-shrink-0">
                      <p className="text-lg font-bold">{l.niveau}</p>
                      <p className="text-[11px] text-muted-foreground">{a?.anneeScolaire ?? anneeScolaireDe(l.niveau)}</p>
                    </div>
                    <div className="flex-1 min-w-[180px] space-y-1">
                      {a ? (
                        <>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${COULEUR_SOURCE[a.source]}`}>
                              {a.reprisSenclass ? 'SenClass, corrigé' : LIBELLE_SOURCE[a.source]}
                            </span>
                            {a.document && <Badge variant="outline" className="gap-1 text-[10px]"><Paperclip className="h-3 w-3" />Document joint</Badge>}
                          </div>
                          <p className="text-sm text-muted-foreground">
                            {[a.etablissement ?? school?.name, a.classe, a.effectif ? `${a.effectif} élèves` : null].filter(Boolean).join(' · ')}
                          </p>
                          {a.source === 'senclass_calcule' && (
                            <p className="text-xs text-amber-700">Bulletins non publiés : moyennes recalculées avec toutes les notes de devoir.</p>
                          )}
                        </>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          {l.niveau === NIVEAU_EXAMEN[session.type]
                            ? 'Rien encore : les notes de cette année apparaissent une fois les bulletins publiés (ou le semestre terminé).'
                            : 'Aucune note : élève arrivé en cours de cycle, ou année antérieure à SenClass.'}
                        </p>
                      )}
                    </div>
                    {a && moy?.annuelle !== null && moy?.annuelle !== undefined && (
                      <div className="text-right">
                        <p className="text-lg font-bold">{formatNote(moy.annuelle)}</p>
                        <p className="text-[11px] text-muted-foreground">{a.rangAnnuel ? `rang ${a.rangAnnuel}${a.effectif ? `/${a.effectif}` : ''}` : 'moyenne annuelle'}</p>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 mt-3">
                    {a && a.matieres.some(matiereRenseignee) && (
                      <Button variant="ghost" size="sm" className="gap-1.5 h-8" onClick={() => setOuverte(ouverte === cle ? null : cle)}>
                        <Eye className="h-3.5 w-3.5" />{ouverte === cle ? 'Masquer' : 'Voir les notes'}
                      </Button>
                    )}
                    <Button variant="outline" size="sm" className="gap-1.5 h-8" onClick={() => saisir(l)}>
                      <Pencil className="h-3.5 w-3.5" />
                      {!a || a.source === 'depot' ? 'Saisir les notes' : a.source === 'saisie' ? 'Modifier' : 'Corriger'}
                    </Button>
                    {a?.document ? (
                      <Button variant="outline" size="sm" className="gap-1.5 h-8" onClick={() => voirDocument(a.document!)}>
                        <Paperclip className="h-3.5 w-3.5" />Voir le document
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" className="gap-1.5 h-8" disabled={enCours === l.niveau}
                        onClick={() => { setDepotPour(l); fichier.current?.click(); }}>
                        {enCours === l.niveau ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />}Déposer un document
                      </Button>
                    )}
                    {a?.id && (
                      <Button variant="ghost" size="sm" className="gap-1.5 h-8 text-muted-foreground" onClick={() => setASupprimer(a)}>
                        {a.reprisSenclass ? <><RotateCcw className="h-3.5 w-3.5" />Revenir aux notes SenClass</>
                          : <><Trash2 className="h-3.5 w-3.5" />{a.source === 'senclass' || a.source === 'senclass_calcule' ? 'Retirer le document' : 'Effacer'}</>}
                      </Button>
                    )}
                  </div>

                  {a && ouverte === cle && <TableauAnnee annee={a} />}
                </div>
              );
            })}
          </div>

          <input ref={fichier} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden"
            onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void deposer(f); }} />

          <div className="flex justify-between gap-2 flex-wrap pt-2">
            <Button variant="outline" className="gap-2" disabled={enCours === 'figer'} onClick={() => figer(!fige)}>
              {fige ? <><LockOpen className="h-4 w-4" />Défiger</> : <><Lock className="h-4 w-4" />Figer pour le dépôt</>}
            </Button>
            <Button className="gap-2" onClick={() => setImpression(true)}><Printer className="h-4 w-4" />Imprimer le dossier</Button>
          </div>
        </DialogContent>
      </Dialog>

      {edition && (
        <EditeurAnnee
          titre={edition.titre}
          description={edition.annee.reprisSenclass
            ? 'Vos corrections remplacent les notes de SenClass pour cette année. « Revenir aux notes SenClass » les annule.'
            : 'Les notes du livret de cette année, telles qu\'elles figurent sur le document de l\'établissement.'}
          annee={edition.annee}
          programmes={programmes(edition.annee.niveau)}
          seuil={seuilDe(edition.annee.niveau)}
          onFermer={() => setEdition(null)}
          onEnregistrer={async a => {
            await donnees.enregistrerAnnee(profil, a);
            await donnees.rechargerEleve(profil);
            toast({ title: 'Année enregistrée', description: `${a.niveau} · ${a.anneeScolaire}` });
          }}
        />
      )}

      <AlertDialog open={!!aSupprimer} onOpenChange={o => !o && setASupprimer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {aSupprimer?.reprisSenclass ? 'Revenir aux notes SenClass ?' : aSupprimer?.source.startsWith('senclass') ? 'Retirer le document ?' : 'Effacer cette année ?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {aSupprimer?.reprisSenclass
                ? 'Vos corrections de cette année sont abandonnées ; le dossier reprend les notes des bulletins.'
                : aSupprimer?.source.startsWith('senclass')
                  ? 'Le document joint est retiré du dossier. Les notes de SenClass restent.'
                  : 'Les notes saisies et le document joint de cette année sont effacés du dossier de l\'élève.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={async () => {
              if (!aSupprimer?.id) return;
              try { await donnees.supprimerAnnee(aSupprimer.id); await donnees.rechargerEleve(profil); }
              catch (e) { toast({ title: 'Impossible', description: (e as Error).message, variant: 'destructive' }); }
              setASupprimer(null);
            }}>Confirmer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {impression && (
        <ImpressionDossiers session={session} dossiers={[{ infos, annees: fige?.annees ?? annees }]} onFermer={() => setImpression(false)} />
      )}
    </>
  );
};

/** Les notes d'une année, comme sur le livret. */
const TableauAnnee = ({ annee }: { annee: AnneeCursus }) => {
  const P = Array.from({ length: annee.nbPeriodes }, (_, i) => i);
  const d = moyennesDeduites(annee);
  return (
    <div className="mt-3 border rounded-lg overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="bg-muted/50">
          <tr>
            <th className="text-left p-2 font-medium">Discipline</th>
            <th className="p-2 font-medium">Coef</th>
            {P.map(i => <th key={i} className="p-2 font-medium">{libellePeriode(annee, i)}</th>)}
          </tr>
        </thead>
        <tbody>
          {annee.matieres.filter(matiereRenseignee).map(m => (
            <tr key={m.matiere} className="border-t">
              <td className="p-2">{m.matiere}</td>
              <td className="p-2 text-center">{m.coefficient ?? ''}</td>
              {P.map(i => (
                <td key={i} className="p-2 text-center">
                  {formatNote(m.notes[i]?.note)}{m.notes[i]?.rang ? <span className="text-muted-foreground"> ({m.notes[i].rang})</span> : null}
                </td>
              ))}
            </tr>
          ))}
          <tr className="border-t bg-muted/20 font-medium">
            <td className="p-2" colSpan={2}>Moyenne · rang</td>
            {P.map(i => (
              <td key={i} className="p-2 text-center">
                {formatNote(d.periodes[i])}{annee.periodes[i]?.rang ? <span className="text-muted-foreground"> ({annee.periodes[i].rang})</span> : null}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      {annee.decision && <p className="px-2 py-1.5 text-xs border-t">Décision : <span className="font-medium">{annee.decision}</span></p>}
    </div>
  );
};
