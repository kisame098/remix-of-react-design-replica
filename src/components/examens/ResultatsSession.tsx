import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, Award, Check, ClipboardPaste, Info, Loader2, Lock, LockOpen, Search, Target, TrendingUp, Trophy, UserX, XCircle,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { chargerResultatsPasses, type SessionExamen } from '@/hooks/useExamensNationaux';
import { LIBELLE_EXAMEN, formatNote } from '@/lib/examens';
import {
  LIBELLE_STATUT, STATUTS, bilan, estAdmis, fiabilite, lireListe, mentionDeduite,
  type LigneLue, type ResultatCandidat, type StatutResultat,
} from '@/lib/examensResultats';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import { nomComplet, type DonneesSession, type InfosCandidat } from './infosCandidat';
import { usePrevisions, type LignePrevision } from './PrevisionsSession';

// ═══════════════════════════════════════════════════════════════════════════
// RÉSULTATS OFFICIELS (cahier des charges §6) : la saisie, comme la saisie des
// notes (un tableau, enregistrement automatique), ou une liste collée ; le
// taux par classe et par série ; la comparaison avec la prévision ;
// l'évolution d'une année à l'autre. La prévision du moment est gardée avec
// chaque résultat : c'est elle qui ajuste les prévisions des années suivantes.
// ═══════════════════════════════════════════════════════════════════════════

const pct = (p: number | null) => (p === null ? '—' : `${Math.round(p * 100)} %`);
const COULEUR_STATUT: Record<StatutResultat, string> = {
  admis_1: 'text-green-700', admis_2: 'text-green-600', ajourne: 'text-red-600', absent: 'text-muted-foreground',
};

export const ResultatsSession = ({ session, infos, donnees, cursusLoading }: {
  session: SessionExamen; infos: Map<string, InfosCandidat>; donnees: DonneesSession; cursusLoading: boolean;
}) => {
  const { school } = useAuth();
  const bac = session.type === 'bac';
  const seuil = session.reglages.prevision.seuilAdmission;
  const { lignes: previsions } = usePrevisions(session, infos, !cursusLoading);
  // On attend la prévision du moment : elle est gardée avec chaque résultat.
  const pretes = previsions !== null;
  const verrou = session.verrouillee;
  const bloque = verrou || !pretes;
  const parCandidat = useMemo(() => new Map((previsions ?? []).map((l: LignePrevision) => [l.info.candidat.id, l.prevision])), [previsions]);

  const [classe, setClasse] = useState('toutes');
  const [recherche, setRecherche] = useState('');
  const [coller, setColler] = useState(false);
  const [passees, setPassees] = useState<{ annee: string; taux: number | null; presents: number }[]>([]);
  useEffect(() => {
    if (!school?.id) return;
    chargerResultatsPasses(school.id, session.type, session.id)
      .then(r => setPassees(r.map(x => { const b = bilan(x.resultats); return { annee: x.session.anneeScolaire, taux: b.taux, presents: b.presents }; })))
      .catch(() => setPassees([]));
  }, [school?.id, session.type, session.id]);

  const tous = useMemo(() => [...infos.values()].sort((a, b) => (a.classe ?? '').localeCompare(b.classe ?? '') || nomComplet(a).localeCompare(nomComplet(b))), [infos]);
  const classes = useMemo(() => [...new Map(tous.filter(i => i.classId).map(i => [i.classId!, i.classe ?? ''])).entries()], [tous]);
  const dansClasse = tous.filter(i => classe === 'toutes' || i.classId === classe);
  const b = bilan(dansClasse.map(i => i.candidat.resultat));
  const f = fiabilite(dansClasse.map(i => i.candidat.resultat), seuil);
  const affiches = dansClasse.filter(i => !recherche.trim() || `${nomComplet(i)} ${i.candidat.numeroTable ?? ''}`.toLowerCase().includes(recherche.trim().toLowerCase()));

  // ─── Enregistrement : immédiat pour un choix, 800 ms après la frappe d'une moyenne ───
  const [etat, setEtat] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [brouillons, setBrouillons] = useState<Record<string, string>>({});
  const minuteurs = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  /** Le résultat complété : mention déduite, prévision du moment gardée la première fois. */
  const completer = (i: InfosCandidat, r: ResultatCandidat): ResultatCandidat => {
    const p = parCandidat.get(i.candidat.id);
    const prevision = i.candidat.resultat?.prevision ?? (p?.suffisant ? { pAdmis: p.pAdmis, moyenne: p.brut.moyenne, ecart: p.brut.ecart } : undefined);
    const auto = mentionDeduite(r, bac);
    const mention = estAdmis(r.statut) ? (r.mention ?? auto) : undefined;
    return { statut: r.statut, moyenne: r.moyenne, mention, prevision };
  };
  const enregistrer = async (lignes: { candidatId: string; resultat: ResultatCandidat | null }[]) => {
    setEtat('saving');
    try { await donnees.modifierResultats(lignes); setEtat('saved'); } catch (e) {
      setEtat('error');
      toast({ title: 'Erreur de sauvegarde', description: (e as Error).message, variant: 'destructive' });
    }
  };
  const changerStatut = (i: InfosCandidat, v: string) => {
    if (v === '__aucun__') { void enregistrer([{ candidatId: i.candidat.id, resultat: null }]); return; }
    const avant = i.candidat.resultat;
    const statut = v as StatutResultat;
    void enregistrer([{ candidatId: i.candidat.id, resultat: completer(i, { statut, moyenne: statut === 'absent' ? undefined : avant?.moyenne, mention: undefined }) }]);
  };
  const changerMention = (i: InfosCandidat, v: string) => {
    const r = i.candidat.resultat;
    if (!r) return;
    void enregistrer([{ candidatId: i.candidat.id, resultat: { ...completer(i, { ...r, mention: v === '__auto__' ? undefined : v }) } }]);
  };
  const changerMoyenne = (i: InfosCandidat, v: string) => {
    const t = v.replace(',', '.');
    if (t !== '' && !(Number(t) >= 0 && Number(t) <= 20)) return;
    setBrouillons(prev => ({ ...prev, [i.candidat.id]: v }));
    const r = i.candidat.resultat;
    if (!r) return;
    const ancien = minuteurs.current.get(i.candidat.id);
    if (ancien) clearTimeout(ancien);
    setEtat('saving');
    minuteurs.current.set(i.candidat.id, setTimeout(() => {
      minuteurs.current.delete(i.candidat.id);
      void enregistrer([{ candidatId: i.candidat.id, resultat: completer(i, { ...r, moyenne: t === '' ? undefined : Number(t), mention: r.mention === mentionDeduite(r, bac) ? undefined : r.mention }) }]);
    }, 800));
  };

  const basculerVerrou = async () => {
    try {
      await donnees.verrouiller(!verrou);
      toast({ title: verrou ? 'Session rouverte' : 'Session verrouillée', description: verrou ? 'Les résultats se modifient de nouveau.' : 'Les résultats ne se modifient plus.' });
    } catch (e) { toast({ title: 'Erreur', description: (e as Error).message, variant: 'destructive' }); }
  };

  // Taux par classe, et par série.
  const groupes = (cle: (i: InfosCandidat) => string | undefined) => {
    const m = new Map<string, InfosCandidat[]>();
    for (const i of tous) { const k = cle(i); if (!k) continue; m.set(k, [...(m.get(k) ?? []), i]); }
    return [...m.entries()].sort((x, y) => x[0].localeCompare(y[0])).map(([nom, l]) => ({ nom, b: bilan(l.map(i => i.candidat.resultat)) }));
  };
  const parClasse = groupes(i => i.classe);
  const parSerie = bac ? groupes(i => i.serie) : [];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-xl font-bold text-foreground">Résultats officiels</h2>
          <p className="text-sm text-muted-foreground mt-0.5 max-w-2xl">
            Le résultat de chaque candidat au {LIBELLE_EXAMEN[session.type]}, sa moyenne et sa mention si vous les connaissez. Ils mesurent la fiabilité des
            prévisions et servent à les ajuster les années suivantes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground min-w-[110px] text-right">
            {etat === 'saving' && <span className="animate-pulse">Enregistrement...</span>}
            {etat === 'saved' && <span className="flex items-center gap-1 justify-end text-green-600"><Check className="h-3.5 w-3.5" />Enregistré</span>}
            {etat === 'error' && <span className="flex items-center gap-1 justify-end text-destructive"><AlertCircle className="h-3.5 w-3.5" />Erreur</span>}
          </span>
          <Button variant="outline" size="sm" className="gap-1.5 h-9" disabled={bloque} onClick={() => setColler(true)}>
            <ClipboardPaste className="h-4 w-4" />Coller une liste
          </Button>
          <Button variant={verrou ? 'outline' : 'secondary'} size="sm" className="gap-1.5 h-9" onClick={basculerVerrou}>
            {verrou ? <><LockOpen className="h-4 w-4" />Rouvrir</> : <><Lock className="h-4 w-4" />Verrouiller</>}
          </Button>
        </div>
      </div>

      {verrou && (
        <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
          <Lock className="h-4 w-4" />Session verrouillée : les résultats sont en lecture seule. « Rouvrir » pour corriger.
        </div>
      )}

      {!pretes && !verrou && (
        <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />Calcul de la prévision du moment, gardée avec chaque résultat…
        </div>
      )}

      {/* ── Chiffres clés ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Taux de réussite</p>
              <p className="text-3xl font-bold mt-1">{pct(b.taux)}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {b.presents ? `${b.admis1 + b.admis2} admis sur ${b.presents} présents` : 'aucun résultat saisi'}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-primary/10 text-primary"><Trophy className="h-5 w-5" /></div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Admis</p>
              <p className="text-3xl font-bold mt-1">{b.admis1 + b.admis2}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{b.admis1} au 1er tour · {b.admis2} au 2nd tour</p>
            </div>
            <div className="p-2 rounded-lg bg-green-500/10 text-green-600"><Award className="h-5 w-5" /></div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Ajournés</p>
              <p className="text-3xl font-bold mt-1">{b.ajournes}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{b.absents} absent{b.absents > 1 ? 's' : ''} · {b.candidats - b.saisis} non saisi{b.candidats - b.saisis > 1 ? 's' : ''}</p>
            </div>
            <div className="p-2 rounded-lg bg-red-500/10 text-red-600"><XCircle className="h-5 w-5" /></div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Prévision</p>
              <p className="text-3xl font-bold mt-1">{b.prevus === null ? '—' : Math.round(b.prevus)}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {b.prevus === null ? 'aucune prévision gardée' : `admis attendus · ${b.admis1 + b.admis2} réels`}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-600"><Target className="h-5 w-5" /></div>
          </CardContent>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        {/* ── Par classe et par série ── */}
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Par classe{bac ? ' et par série' : ''}</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead></TableHead>
                  <TableHead className="text-center">Présents</TableHead>
                  <TableHead className="text-center">Admis</TableHead>
                  <TableHead className="text-center">Taux</TableHead>
                  <TableHead className="text-center">Prévu</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...parClasse, ...(parSerie.length > 1 ? parSerie.map(x => ({ ...x, nom: `Série ${x.nom}` })) : [])].map(({ nom, b: x }) => (
                  <TableRow key={nom}>
                    <TableCell className="font-medium text-sm">{nom}</TableCell>
                    <TableCell className="text-center text-sm">{x.presents}</TableCell>
                    <TableCell className="text-center text-sm">{x.admis1 + x.admis2}</TableCell>
                    <TableCell className={`text-center text-sm font-semibold ${x.taux === null ? '' : x.taux >= 0.5 ? 'text-green-600' : 'text-red-500'}`}>{pct(x.taux)}</TableCell>
                    <TableCell className="text-center text-sm text-muted-foreground">{x.prevus === null || !x.presents ? '—' : pct(x.prevus / x.presents)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* ── Fiabilité de la prévision, et d'une année à l'autre ── */}
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Target className="h-4 w-4" />Fiabilité de la prévision</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {!f ? (
              <p className="text-sm text-muted-foreground">Elle se mesure dès que des résultats sont saisis : la prévision du moment est gardée avec chaque résultat.</p>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {f.tranches.filter(t => t.n).map(t => (
                    <div key={t.de} className="rounded-lg border p-2.5">
                      <p className="text-[11px] text-muted-foreground">Annoncés {Math.round(t.de * 100)}–{Math.round(t.a * 100)} %</p>
                      <p className="text-lg font-bold">{pct(t.reel)} <span className="text-xs font-normal text-muted-foreground">admis</span></p>
                      <p className="text-[11px] text-muted-foreground">{t.n} élève{t.n > 1 ? 's' : ''}, annoncés {pct(t.annonce)} en moyenne</p>
                    </div>
                  ))}
                </div>
                <p className="text-sm">
                  Écart moyen de la prévision : <strong>{formatNote(f.brier)}</strong>
                  {' '}contre <strong>{formatNote(f.brierNaif)}</strong> pour la règle « moyenne ≥ {formatNote(seuil)} = admis »
                  {' '}— {f.brier <= f.brierNaif
                    ? <span className="text-green-600 font-medium">la prévision fait mieux.</span>
                    : <span className="text-amber-600 font-medium">la règle simple a fait mieux cette fois ; les résultats saisis ajusteront la prochaine prévision.</span>}
                </p>
                <p className="text-[11px] text-muted-foreground flex gap-1.5"><Info className="h-3 w-3 mt-0.5 flex-shrink-0" />Score de Brier (0 = parfait) sur {f.n} présent{f.n > 1 ? 's' : ''} dont la prévision a été gardée.</p>
              </>
            )}
            {passees.length > 0 && (
              <div className="pt-2 border-t">
                <p className="text-sm font-medium flex items-center gap-1.5 mb-1.5"><TrendingUp className="h-4 w-4" />D'une année à l'autre</p>
                <div className="flex flex-wrap gap-2">
                  {[...passees, { annee: session.anneeScolaire, taux: bilan(tous.map(i => i.candidat.resultat)).taux, presents: 0 }].map(x => (
                    <Badge key={x.annee} variant={x.annee === session.anneeScolaire ? 'default' : 'secondary'} className="font-normal">
                      {x.annee} : {pct(x.taux)}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Saisie ── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <CardTitle className="text-base">Saisie des résultats</CardTitle>
            <div className="flex items-center gap-3">
              <Select value={classe} onValueChange={setClasse}>
                <SelectTrigger className="w-40 h-8 text-sm" aria-label="Classe"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="toutes">Toutes les classes</SelectItem>
                  {classes.map(([id, nom]) => <SelectItem key={id} value={id}>{nom}</SelectItem>)}
                </SelectContent>
              </Select>
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input placeholder="Nom ou n° de table..." value={recherche} onChange={e => setRecherche(e.target.value)} className="pl-8 w-48 h-8 text-sm" />
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[170px]">Élève</TableHead>
                  <TableHead>Classe</TableHead>
                  <TableHead>N° de table</TableHead>
                  <TableHead className="min-w-[190px]">Résultat</TableHead>
                  <TableHead className="text-center">Moyenne</TableHead>
                  {bac && <TableHead className="min-w-[150px]">Mention</TableHead>}
                  <TableHead className="text-center">Prévu</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {affiches.length === 0 ? (
                  <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground text-sm">Aucun candidat</TableCell></TableRow>
                ) : affiches.map(i => {
                  const r = i.candidat.resultat;
                  const p = r?.prevision?.pAdmis ?? (parCandidat.get(i.candidat.id)?.suffisant ? parCandidat.get(i.candidat.id)!.pAdmis : null);
                  const auto = r ? mentionDeduite(r, bac) : undefined;
                  return (
                    <TableRow key={i.candidat.id}>
                      <TableCell>
                        <div className="font-medium text-sm leading-tight">{i.nom}</div>
                        <div className="text-xs text-muted-foreground">{i.prenoms}</div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{i.classe}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{i.candidat.numeroTable ?? '—'}</TableCell>
                      <TableCell>
                        <Select value={r?.statut ?? '__aucun__'} onValueChange={v => changerStatut(i, v)} disabled={bloque}>
                          <SelectTrigger className={`h-8 text-sm ${r ? COULEUR_STATUT[r.statut] : 'text-muted-foreground'}`} aria-label={`Résultat de ${nomComplet(i)}`}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__aucun__">Non saisi</SelectItem>
                            {STATUTS.map(s => <SelectItem key={s} value={s}>{LIBELLE_STATUT[s]}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <Input inputMode="decimal" className="w-20 text-center mx-auto h-8" placeholder="-" aria-label={`Moyenne de ${nomComplet(i)}`}
                          disabled={bloque || !r || r.statut === 'absent'}
                          value={brouillons[i.candidat.id] ?? (r?.moyenne !== undefined ? String(r.moyenne).replace('.', ',') : '')}
                          onChange={e => changerMoyenne(i, e.target.value)} />
                      </TableCell>
                      {bac && (
                        <TableCell>
                          {r && estAdmis(r.statut) ? (
                            <Select value={r.mention && r.mention !== auto ? r.mention : '__auto__'} onValueChange={v => changerMention(i, v)} disabled={bloque}>
                              <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__auto__">{auto ? `${auto} (d'après la moyenne)` : 'Non renseignée'}</SelectItem>
                                {['Passable', 'Assez Bien', 'Bien', 'Très Bien'].map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          ) : <span className="text-muted-foreground text-sm">—</span>}
                        </TableCell>
                      )}
                      <TableCell className="text-center text-sm text-muted-foreground">{p === null ? '—' : pct(p)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <CollerListe ouvert={coller} onFermer={() => setColler(false)} candidats={tous}
        onAppliquer={lignes => enregistrer(lignes.map(l => {
          const i = infos.get(l.candidatId!)!;
          return { candidatId: l.candidatId!, resultat: completer(i, { statut: l.statut!, moyenne: l.statut === 'absent' ? undefined : l.moyenne, mention: l.mention }) };
        }))} />
    </div>
  );
};

/** Coller une liste (relevé officiel, tableur) : aperçu de ce qui est reconnu, puis enregistrement. */
const CollerListe = ({ ouvert, onFermer, candidats, onAppliquer }: {
  ouvert: boolean; onFermer: () => void; candidats: InfosCandidat[]; onAppliquer: (l: LigneLue[]) => Promise<void>;
}) => {
  const [texte, setTexte] = useState('');
  const [enCours, setEnCours] = useState(false);
  const lues = useMemo(() => lireListe(texte, candidats.map(i => ({
    id: i.candidat.id, nom: nomComplet(i), numeroTable: i.candidat.numeroTable, matricule: i.matricule,
  }))), [texte, candidats]);
  const valides = lues.filter(l => l.candidatId && l.statut);
  const nom = (id?: string) => { const i = candidats.find(x => x.candidat.id === id); return i ? nomComplet(i) : ''; };
  const appliquer = async () => {
    setEnCours(true);
    try { await onAppliquer(valides); toast({ title: `${valides.length} résultat${valides.length > 1 ? 's' : ''} enregistré${valides.length > 1 ? 's' : ''}` }); setTexte(''); onFermer(); }
    finally { setEnCours(false); }
  };
  return (
    <Dialog open={ouvert} onOpenChange={o => !o && onFermer()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Coller une liste de résultats</DialogTitle>
          <DialogDescription>
            Une ligne par candidat, copiée du relevé ou d'un tableur : son numéro de table, son matricule ou son nom, et le résultat
            (admis, second tour, ajourné, absent), avec la mention et la moyenne (à virgule) si elles y sont.
          </DialogDescription>
        </DialogHeader>
        <Textarea rows={7} value={texte} onChange={e => setTexte(e.target.value)} aria-label="Liste collée"
          placeholder={'12345  DIOP Awa  Admis  Assez Bien  12,45\n12346  FALL Moussa  Ajourné  8,90'} />
        {lues.length > 0 && (
          <div className="rounded-lg border divide-y max-h-64 overflow-y-auto text-sm">
            {lues.map((l, k) => (
              <div key={k} className="flex items-center gap-2 px-3 py-1.5">
                {l.candidatId && l.statut
                  ? <Check className="h-3.5 w-3.5 text-green-600 flex-shrink-0" />
                  : <UserX className="h-3.5 w-3.5 text-amber-500 flex-shrink-0" />}
                <span className="flex-1 truncate">
                  {l.candidatId ? <strong>{nom(l.candidatId)}</strong> : <span className="text-muted-foreground">{l.ligne}</span>}
                  {l.candidatId && !l.statut && <span className="text-amber-600"> — résultat non reconnu</span>}
                  {!l.candidatId && <span className="text-amber-600"> — candidat non reconnu</span>}
                </span>
                {l.statut && <span className={COULEUR_STATUT[l.statut]}>{LIBELLE_STATUT[l.statut]}</span>}
                {l.mention && <Badge variant="secondary" className="font-normal">{l.mention}</Badge>}
                {l.moyenne !== undefined && <span className="text-muted-foreground">{formatNote(l.moyenne)}</span>}
              </div>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onFermer}>Annuler</Button>
          <Button onClick={appliquer} disabled={!valides.length || enCours}>
            {enCours && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}Enregistrer {valides.length || ''} résultat{valides.length > 1 ? 's' : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
