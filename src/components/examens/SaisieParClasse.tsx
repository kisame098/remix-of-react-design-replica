import { useEffect, useMemo, useState } from 'react';
import { FolderOpen, Info, Loader2, Save } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useSchool } from '@/contexts/SchoolContext';
import type { SessionExamen } from '@/hooks/useExamensNationaux';
import {
  NIVEAUX_DU_CYCLE, NIVEAU_EXAMEN, aDesNotes, anneeScolaireDuNiveau, anneeVide, calculerRangs, decisionProposee, formatNote,
  lireNote, moyennesDeduites, redimensionnerPeriodes, type AnneeCursus,
} from '@/lib/examens';
import { programmeProbable, programmesDuNiveau } from '@/lib/examensProgramme';
import { cycleDuNiveau, lireConfigScolarite } from '@/lib/configScolarite';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from '@/hooks/use-toast';
import { nomComplet, type DonneesSession, type InfosCandidat } from './infosCandidat';

// ═══════════════════════════════════════════════════════════════════════════
// SAISIE DES ANNÉES PASSÉES, PAR CLASSE — comme la saisie des notes : un
// tableau élèves × disciplines pour UNE période d'UNE année du cycle. Entrée
// descend d'une ligne. Pour une école qui n'a que le récapitulatif, le mode
// « Moyennes seulement » suffit.
//
// Les élèves dont l'année vient de SenClass ne se saisissent pas ici (leur
// ligne est grisée) : on corrige une année SenClass depuis le dossier.
// ═══════════════════════════════════════════════════════════════════════════

const MOYENNES = 'moyennes';
const ETAB = '__etablissement__';

export const SaisieParClasse = ({ session, infos, cursusLoading, donnees, onOuvrir }: {
  session: SessionExamen;
  infos: Map<string, InfosCandidat>;
  cursusLoading: boolean;
  donnees: DonneesSession;
  onOuvrir: (candidatId: string) => void;
}) => {
  const { school } = useAuth();
  const ecole = useSchool();
  const config = lireConfigScolarite(school?.settings);

  const classes = useMemo(() => {
    const ids = new Set([...infos.values()].map(i => i.classId).filter(Boolean));
    return ecole.classes.filter(c => ids.has(c.id)).sort((a, b) => a.name.localeCompare(b.name));
  }, [infos, ecole.classes]);
  const niveaux = NIVEAUX_DU_CYCLE[session.type];

  const [classId, setClassId] = useState<string>('');
  const [niveau, setNiveau] = useState<string>(niveaux.find(n => n !== NIVEAU_EXAMEN[session.type]) ?? niveaux[0]);
  const [programmeCle, setProgrammeCle] = useState<string>('');
  const [periode, setPeriode] = useState<string>('0');
  const [valeurs, setValeurs] = useState<Record<string, Record<string, string>>>({});
  const [initiales, setInitiales] = useState<Record<string, Record<string, string>>>({});
  const [rangs, setRangs] = useState(true);
  const [enCours, setEnCours] = useState(false);

  useEffect(() => { if (!classId && classes[0]) setClassId(classes[0].id); }, [classes, classId]);

  const cycle = cycleDuNiveau(niveau);
  const nbPeriodes = cycle ? config[cycle].periodes : 2;
  const seuil = cycle ? config[cycle].seuil : 10;

  const eleves = useMemo(() => [...infos.values()]
    .filter(i => i.classId === classId)
    .sort((a, b) => nomComplet(a).localeCompare(nomComplet(b))), [infos, classId]);
  const serieDeLaClasse = eleves.find(e => e.serie)?.serie;

  const programmes = useMemo(() => programmesDuNiveau(ecole, niveau), [ecole, niveau]);
  const programme = programmes.find(p => p.cle === programmeCle) ?? programmeProbable(programmes, serieDeLaClasse);
  useEffect(() => { setProgrammeCle(''); }, [niveau, classId]);

  /** L'année de ce niveau pour un élève : celle du dossier, ou une année neuve à saisir. */
  const anneeDe = (i: InfosCandidat): { annee: AnneeCursus; verrouillee: boolean } => {
    const existante = i.lignes.find(l => l.niveau === niveau)?.annee;
    if (existante && (existante.source === 'senclass' || existante.source === 'senclass_calcule')) return { annee: existante, verrouillee: true };
    if (existante) return { annee: existante.nbPeriodes === nbPeriodes ? existante : redimensionnerPeriodes(existante, Math.max(existante.nbPeriodes, nbPeriodes)), verrouillee: false };
    return {
      annee: {
        ...anneeVide({
          anneeScolaire: anneeScolaireDuNiveau(session.type, session.anneeScolaire, niveau), niveau, nbPeriodes,
          matieres: programme?.matieres, serie: programme?.serie,
        }),
      },
      verrouillee: false,
    };
  };

  // Les colonnes : disciplines du programme, plus celles déjà saisies ailleurs.
  const colonnes = useMemo(() => {
    const noms = (programme?.matieres ?? []).map(m => m.matiere);
    for (const e of eleves) for (const m of e.lignes.find(l => l.niveau === niveau)?.annee?.matieres ?? []) {
      if (!noms.includes(m.matiere)) noms.push(m.matiere);
    }
    return noms;
  }, [programme, eleves, niveau]);

  const modeMoyennes = periode === MOYENNES;
  const ip = Number(periode);
  const cles = modeMoyennes ? [...Array.from({ length: nbPeriodes }, (_, i) => `p${i}`), 'annuelle'] : colonnes;

  // (Re)remplit le tableau quand on change de classe, d'année, de période ou après un enregistrement.
  useEffect(() => {
    const v: Record<string, Record<string, string>> = {};
    for (const e of eleves) {
      const { annee } = anneeDe(e);
      const ligne: Record<string, string> = { [ETAB]: annee.etablissement ?? '' };
      if (modeMoyennes) {
        annee.periodes.forEach((p, i) => { ligne[`p${i}`] = p.moyenne === null ? '' : formatNote(p.moyenne); });
        ligne.annuelle = annee.moyenneAnnuelle === null ? '' : formatNote(annee.moyenneAnnuelle);
      } else {
        for (const m of annee.matieres) {
          const n = m.notes[ip]?.note;
          ligne[m.matiere] = n === null || n === undefined ? '' : formatNote(n);
        }
      }
      v[e.candidat.id] = ligne;
    }
    setValeurs(v);
    setInitiales(v);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eleves, niveau, periode, programme?.cle, nbPeriodes]);

  const modifiees = eleves.filter(e => JSON.stringify(valeurs[e.candidat.id] ?? {}) !== JSON.stringify(initiales[e.candidat.id] ?? {}));
  const invalides = eleves.flatMap(e => cles
    .filter(k => lireNote(valeurs[e.candidat.id]?.[k] ?? '') === 'invalide')
    .map(k => `${nomComplet(e)} — ${k.startsWith('p') && modeMoyennes ? `moyenne ${Number(k.slice(1)) + 1}` : k}`));

  const enregistrer = async () => {
    if (invalides.length) {
      toast({ title: 'Notes à corriger', description: invalides.slice(0, 4).join(' · '), variant: 'destructive' });
      return;
    }
    setEnCours(true);
    try {
      // Les années de toute la grille (pour les rangs), modifiées ou non.
      const lignes = eleves.flatMap(e => {
        const { annee, verrouillee } = anneeDe(e);
        if (verrouillee) return [];
        const v = valeurs[e.candidat.id] ?? {};
        const a: AnneeCursus = structuredClone(annee);
        a.etablissement = v[ETAB]?.trim() || undefined;
        if (modeMoyennes) {
          a.periodes = a.periodes.map((p, i) => ({ ...p, moyenne: lireNote(v[`p${i}`] ?? '') as number | null }));
          a.moyenneAnnuelle = lireNote(v.annuelle ?? '') as number | null;
        } else {
          for (const nom of colonnes) {
            const note = lireNote(v[nom] ?? '') as number | null;
            let m = a.matieres.find(x => x.matiere === nom);
            if (!m) {
              if (note === null) continue;
              m = { matiere: nom, coefficient: programme?.matieres.find(x => x.matiere === nom)?.coefficient ?? null, notes: Array.from({ length: a.nbPeriodes }, () => ({ note: null, rang: null })) };
              a.matieres.push(m);
            }
            m.notes[ip] = { ...m.notes[ip], note };
          }
        }
        return [{ eleve: e, annee: a, modifiee: modifiees.includes(e) }];
      });

      let aEnregistrer = lignes.filter(l => l.modifiee);
      if (rangs) {
        // Rangs parmi les élèves de NOTRE école saisis ici ; un élève venu d'ailleurs garde son rang officiel.
        const ici = lignes.filter(l => !l.annee.etablissement && aDesNotes(l.annee));
        const remis = ici.map(l => ({
          ...l.annee,
          matieres: l.annee.matieres.map(m => ({ ...m, notes: m.notes.map(n => ({ ...n, rang: null })) })),
          periodes: l.annee.periodes.map(p => ({ ...p, rang: null })),
          rangAnnuel: null,
        }));
        const classees = calculerRangs(remis);
        ici.forEach((l, k) => { l.annee = { ...classees[k], effectif: l.annee.effectif }; });
        aEnregistrer = lignes.filter(l => l.modifiee || ici.includes(l));
      }
      // Décision laissée vide : celle que donne la moyenne annuelle.
      for (const l of aEnregistrer) {
        if (!l.annee.decision) l.annee.decision = decisionProposee(moyennesDeduites(l.annee).annuelle, seuil);
      }
      await donnees.enregistrerAnnees(aEnregistrer.map(l => ({ studentProfileId: l.eleve.candidat.studentProfileId, annee: l.annee })));
      toast({ title: 'Notes enregistrées', description: `${aEnregistrer.length} élève${aEnregistrer.length > 1 ? 's' : ''} · ${niveau}.` });
    } catch (e) {
      toast({ title: 'Non enregistrées', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setEnCours(false);
    }
  };

  const descendre = (e: React.KeyboardEvent<HTMLInputElement>, ligne: number, col: number) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    document.querySelector<HTMLInputElement>(`[data-case="${ligne + 1}:${col}"]`)?.focus();
  };

  return (
    <div className="p-6 space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Dossiers scolaires — saisie par classe</h2>
        <p className="text-sm text-muted-foreground max-w-3xl">
          Pour les années que SenClass ne connaît pas (élève arrivé en cours de cycle, école nouvelle sur SenClass) :
          recopiez les notes du livret, une période à la fois. Entrée passe à l'élève suivant.
        </p>
      </div>

      <Card>
        <CardContent className="py-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1.5">
            <Label>Classe des candidats</Label>
            <Select value={classId} onValueChange={setClassId}>
              <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
              <SelectContent>{classes.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Année du cycle</Label>
            <Select value={niveau} onValueChange={setNiveau}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{niveaux.map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Programme de l'époque</Label>
            <Select value={programme?.cle ?? ''} onValueChange={setProgrammeCle} disabled={programmes.length < 2}>
              <SelectTrigger><SelectValue placeholder="Aucun programme" /></SelectTrigger>
              <SelectContent>{programmes.map(p => <SelectItem key={p.cle} value={p.cle}>{p.libelle}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Période</Label>
            <Select value={periode} onValueChange={setPeriode}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {Array.from({ length: nbPeriodes }, (_, i) => (
                  <SelectItem key={i} value={String(i)}>{nbPeriodes === 3 ? 'Trimestre' : 'Semestre'} {i + 1}</SelectItem>
                ))}
                <SelectItem value={MOYENNES}>Moyennes seulement</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {cursusLoading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground gap-2"><Loader2 className="h-5 w-5 animate-spin" />Lecture des dossiers…</div>
      ) : eleves.length === 0 ? (
        <Card className="border-dashed"><CardContent className="py-12 text-center text-muted-foreground">Aucun candidat dans cette classe.</CardContent></Card>
      ) : (
        <>
          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-left font-medium p-2 min-w-[190px] sticky left-0 bg-muted/50">Élève</th>
                    <th className="text-left font-medium p-2 min-w-[140px]">Établissement</th>
                    {modeMoyennes
                      ? <>{Array.from({ length: nbPeriodes }, (_, i) => <th key={i} className="font-medium p-2">Moy. {nbPeriodes === 3 ? 'T' : 'S'}{i + 1}</th>)}<th className="font-medium p-2">Annuelle</th></>
                      : colonnes.map(c => <th key={c} className="font-medium p-2 min-w-[72px]">{c}</th>)}
                    {!modeMoyennes && <th className="font-medium p-2">Moy.</th>}
                  </tr>
                </thead>
                <tbody>
                  {eleves.map((e, il) => {
                    const { annee, verrouillee } = anneeDe(e);
                    const v = valeurs[e.candidat.id] ?? {};
                    const moy = !modeMoyennes && !verrouillee ? (() => {
                      const paires = colonnes.flatMap(c => {
                        const n = lireNote(v[c] ?? '');
                        if (n === null || n === 'invalide') return [];
                        const coef = annee.matieres.find(m => m.matiere === c)?.coefficient ?? programme?.matieres.find(m => m.matiere === c)?.coefficient ?? 1;
                        return [{ n, coef }];
                      });
                      const t = paires.reduce((s, p) => s + p.coef, 0);
                      return t > 0 ? paires.reduce((s, p) => s + p.n * p.coef, 0) / t : null;
                    })() : null;
                    return (
                      <tr key={e.candidat.id} className={`border-t ${verrouillee ? 'bg-muted/30 text-muted-foreground' : ''}`}>
                        <td className="p-2 sticky left-0 bg-background">
                          <button className="text-left hover:underline" onClick={() => onOuvrir(e.candidat.id)}>{nomComplet(e)}</button>
                          {verrouillee && <p className="text-[10px]">Notes SenClass — corriger depuis le dossier</p>}
                        </td>
                        <td className="p-1.5">
                          <Input className="h-8" placeholder="Notre école" disabled={verrouillee} value={v[ETAB] ?? ''}
                            onChange={ev => setValeurs(p => ({ ...p, [e.candidat.id]: { ...p[e.candidat.id], [ETAB]: ev.target.value } }))} />
                        </td>
                        {cles.map((k, ic) => {
                          const brut = verrouillee
                            ? (modeMoyennes
                              ? formatNote(k === 'annuelle' ? annee.moyenneAnnuelle : annee.periodes[Number(k.slice(1))]?.moyenne)
                              : formatNote(annee.matieres.find(m => m.matiere === k)?.notes[ip]?.note))
                            : v[k] ?? '';
                          const faux = !verrouillee && lireNote(brut) === 'invalide';
                          return (
                            <td key={k} className="p-1.5">
                              <Input
                                data-case={`${il}:${ic}`}
                                className={`h-8 w-16 text-center ${faux ? 'border-destructive text-destructive' : ''}`}
                                inputMode="decimal" disabled={verrouillee} value={brut}
                                placeholder={modeMoyennes && k !== 'annuelle' && !verrouillee
                                  ? formatNote(moyennesDeduites(annee).periodes[Number(k.slice(1))]) : undefined}
                                onKeyDown={ev => descendre(ev, il, ic)}
                                onChange={ev => setValeurs(p => ({ ...p, [e.candidat.id]: { ...p[e.candidat.id], [k]: ev.target.value } }))}
                              />
                            </td>
                          );
                        })}
                        {!modeMoyennes && <td className="p-2 text-center font-medium">{formatNote(moy)}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <div className="flex items-center justify-between gap-4 flex-wrap">
            <label className="flex items-start gap-2 text-sm cursor-pointer max-w-xl">
              <Checkbox checked={rangs} onCheckedChange={v => setRangs(v === true)} className="mt-0.5" />
              <span>
                Calculer les rangs parmi les élèves de notre école saisis ici.
                <span className="block text-xs text-muted-foreground">
                  Un élève dont l'établissement est renseigné (venu d'ailleurs) garde le rang de son livret, à saisir dans son dossier.
                </span>
              </span>
            </label>
            <div className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground">{modifiees.length} élève{modifiees.length > 1 ? 's' : ''} modifié{modifiees.length > 1 ? 's' : ''}</span>
              <Button className="gap-2" onClick={enregistrer} disabled={enCours || (modifiees.length === 0 && !rangs)}>
                {enCours ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Enregistrer
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground flex items-start gap-1.5">
            <Info className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
            Appréciations, rangs officiels, avis et décision se complètent élève par élève : bouton <FolderOpen className="h-3 w-3 inline" /> ou clic sur le nom.
          </p>
        </>
      )}
    </div>
  );
};
