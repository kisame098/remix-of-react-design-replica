import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle, ArrowLeft, ArrowRight, ArrowUpDown, Check, CheckCircle2, ChevronRight, ClipboardList, FileText, Loader2, Plus,
  Search, Trophy, Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useSchool } from '@/contexts/SchoolContext';
import { useSessionExamen, type SessionExamen } from '@/hooks/useExamensNationaux';
import { urlSaisieAnnee } from '@/components/examens/DossiersScolaires';
import { accesExamensNationaux } from '@/lib/modeGestion';
import { cycleDuNiveau, lireConfigScolarite } from '@/lib/configScolarite';
import { ADMIS, REDOUBLE } from '@/lib/decisionPassage';
import {
  aDesNotes, calculerRangs, decisionProposee, formatNote, libellePeriode, matiereRenseignee, moyenneMatiere, moyennesDeduites,
  type AnneeCursus,
} from '@/lib/examens';
import { programmeProbable, programmesDuNiveau } from '@/lib/examensProgramme';
import { aSaisirIci, anneeASaisir, matiereComplete, niveauxASaisir, situationAnnee } from '@/lib/examensSaisie';
import { nomComplet, useInfosCandidats, type DonneesSession, type InfosCandidat } from '@/components/examens/infosCandidat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';

// ═══════════════════════════════════════════════════════════════════════════
// SAISIE D'UNE ANNÉE PASSÉE, POUR UNE CLASSE DE CANDIDATS — construite comme
// la saisie des notes d'une matière (Gestion des notes) : les matières dans
// une colonne à gauche, un tableau élèves × périodes, la moyenne en vert ou
// en rouge, l'enregistrement automatique.
//
// Seuls les élèves qui ont VRAIMENT quelque chose à saisir sont listés : ceux
// qui ont vécu cette année dans SenClass sont repris de leurs bulletins.
//
// « Moyennes générales » (en tête de la colonne) : établissement d'origine,
// effectif de SA classe, moyenne générale et rang de chaque période (celles du
// bulletin priment sur notre calcul : une autre école calcule peut-être
// autrement), moyenne annuelle, rang, décision.
// ═══════════════════════════════════════════════════════════════════════════

const BILAN = '__bilan__';
type Tri = 'defaut' | 'nom-asc' | 'nom-desc' | 'moy-desc' | 'moy-asc';
/** Une case : `n|matière|période`, `moy|période`, `ann`, `rang`, `etab`, `dec`. */
type Saisies = Record<string, Record<string, string>>;

const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const valeur = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));
const couleur = (n: number | null) => (n === null ? '' : n >= 10 ? 'text-green-600' : 'text-red-500');
const noteValide = (v: string) => v === '' || (!Number.isNaN(Number(v)) && Number(v) >= 0 && Number(v) <= 20);
const rangValide = (v: string) => v === '' || /^[1-9]\d{0,3}$/.test(v);
const entier = (v: string) => (/^[1-9]\d*$/.test(v.trim()) ? Number(v) : null);

/** L'année d'un élève avec ce qu'on a tapé par-dessus. */
const appliquer = (base: AnneeCursus, s: Record<string, string>, coefficients: Map<string, number | null>, seuil: number): AnneeCursus => {
  const a: AnneeCursus = structuredClone(base);
  for (const [cle, v] of Object.entries(s)) {
    const [type, x, y] = cle.split('|');
    const num = v.trim() === '' ? null : Number(v);
    if (type === 'n' || type === 'r') {
      let m = a.matieres.find(z => z.matiere === x);
      if (!m) {
        m = { matiere: x, coefficient: coefficients.get(x) ?? null, notes: Array.from({ length: a.nbPeriodes }, () => ({ note: null, rang: null })) };
        a.matieres.push(m);
      }
      m.notes[Number(y)] = type === 'n' ? { ...m.notes[Number(y)], note: num } : { ...m.notes[Number(y)], rang: entier(v) };
    } else if (type === 'moy') a.periodes[Number(x)] = { ...a.periodes[Number(x)], moyenne: num };
    else if (type === 'pr') a.periodes[Number(x)] = { ...a.periodes[Number(x)], rang: entier(v) };
    else if (type === 'ann') a.moyenneAnnuelle = num;
    else if (type === 'rang') a.rangAnnuel = num && Number.isInteger(num) && num > 0 ? num : null;
    else if (type === 'eff') a.effectif = entier(v);
    else if (type === 'etab') a.etablissement = v.trim() || undefined;
    else if (type === 'dec') a.decision = v || undefined;
  }
  // Décision laissée à SenClass : celle que donne la moyenne, recalculée à chaque saisie.
  if (s.dec === undefined && (!a.decision || a.decision === ADMIS || a.decision === REDOUBLE)) {
    a.decision = decisionProposee(moyennesDeduites(a).annuelle, seuil);
  }
  if (aDesNotes(a)) a.source = 'saisie';
  return a;
};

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

/** La saisie d'UNE classe passée (2nde, 1ère…) : remontée à chaque changement, rien ne se mélange. */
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

  const eleves = useMemo(() => [...infos.values()].filter(i => i.classId === classId), [infos, classId]);
  const situation = (i: InfosCandidat) => situationAnnee(i.lignes.find(l => l.niveau === niveau));
  const aSaisir = useMemo(() => eleves.filter(i => aSaisirIci(situation(i))), [eleves, niveau]); // eslint-disable-line react-hooks/exhaustive-deps
  const deSenclass = eleves.filter(i => !aSaisirIci(situation(i)));
  const nomClasse = eleves[0]?.classe ?? ecole.classes.find(c => c.id === classId)?.name ?? '';

  const programmes = useMemo(() => programmesDuNiveau(ecole, niveau), [ecole, niveau]);
  const [programmeCle, setProgrammeCle] = useState<string>('');
  const programme = programmes.find(p => p.cle === programmeCle) ?? programmeProbable(programmes, eleves.find(e => e.serie)?.serie);
  const coefficients = useMemo(() => new Map((programme?.matieres ?? []).map(m => [m.matiere, m.coefficient])), [programme]);

  // ─── L'état local : les années de départ, et ce qu'on tape ────────────────
  const [bases, setBases] = useState<Record<string, AnneeCursus>>({});
  const [saisies, setSaisies] = useState<Saisies>({});
  const [effectifTous, setEffectifTous] = useState('');
  const [autres, setAutres] = useState<{ matiere: string; coefficient: number | null }[]>([]);
  const pret = useRef('');
  useEffect(() => {
    const cle = `${classId}|${niveau}|${programme?.cle ?? ''}`;
    if (cursusLoading || pret.current === cle) return;
    pret.current = cle;
    const b: Record<string, AnneeCursus> = {};
    for (const i of aSaisir) {
      b[i.candidat.studentProfileId] = anneeASaisir({
        type: session.type, anneeExamen: session.anneeScolaire, niveau, nbPeriodes,
        existante: i.lignes.find(l => l.niveau === niveau)?.annee,
        matieres: programme?.matieres, serie: programme?.serie,
      });
    }
    setBases(prev => ({ ...b, ...Object.fromEntries(Object.entries(prev).filter(([k]) => b[k])) }));
  }, [cursusLoading, session, aSaisir, classId, niveau, nbPeriodes, programme]);

  const annee = (i: InfosCandidat): AnneeCursus | undefined => {
    const b = bases[i.candidat.studentProfileId];
    return b && appliquer(b, saisies[i.candidat.studentProfileId] ?? {}, coefficients, seuil);
  };

  // ─── Enregistrement automatique, comme la saisie des notes ────────────────
  const [etat, setEtat] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const sales = useRef(new Set<string>());
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dernier = useRef({ bases, saisies });
  dernier.current = { bases, saisies };

  const enregistrer = useCallback(async () => {
    const ids = [...sales.current];
    sales.current.clear();
    if (ids.length === 0) return;
    const { bases: b, saisies: s } = dernier.current;
    try {
      // Une matière que l'élève n'a pas suivie (laissée vide) n'est pas gardée dans son dossier.
      await donnees.enregistrerAnnees(ids.filter(id => b[id]).map(id => {
        const a = appliquer(b[id], s[id] ?? {}, coefficients, seuil);
        return { studentProfileId: id, annee: { ...a, matieres: a.matieres.filter(matiereRenseignee) } };
      }));
      setEtat('saved');
    } catch (err) {
      ids.forEach(id => sales.current.add(id));
      setEtat('error');
      toast({ title: 'Erreur de sauvegarde', description: (err as Error).message, variant: 'destructive' });
    }
  }, [donnees, coefficients, seuil]);

  const planifier = (ids: string[]) => {
    ids.forEach(id => sales.current.add(id));
    setEtat('saving');
    if (minuteur.current) clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => { minuteur.current = null; void enregistrerRef.current(); }, 800);
  };
  // En quittant la page (ou en changeant de classe) : ce qui attend part tout de suite.
  const enregistrerRef = useRef(enregistrer);
  enregistrerRef.current = enregistrer;
  useEffect(() => () => { if (minuteur.current) { clearTimeout(minuteur.current); void enregistrerRef.current(); } }, []);

  const changer = (i: InfosCandidat, cle: string, v: string, estNote = true) => {
    if (estNote && !noteValide(v)) return;
    const id = i.candidat.studentProfileId;
    setSaisies(prev => ({ ...prev, [id]: { ...prev[id], [cle]: v } }));
    planifier([id]);
  };
  const changerRang = (i: InfosCandidat, cle: string, v: string) => { if (rangValide(v.trim())) changer(i, cle, v.trim(), false); };
  /** L'effectif tapé une fois, pour chaque élève qui n'en a pas encore (les élèves de l'école, même classe). */
  const remplirEffectif = () => {
    const vides = aSaisir.filter(i => !annee(i)?.effectif).map(i => i.candidat.studentProfileId);
    if (!vides.length) { toast({ title: 'Chaque élève a déjà son effectif' }); return; }
    setSaisies(prev => {
      const n = { ...prev };
      vides.forEach(id => { n[id] = { ...n[id], eff: effectifTous }; });
      return n;
    });
    planifier(vides);
  };
  const lu = (i: InfosCandidat, cle: string, defaut: string) => saisies[i.candidat.studentProfileId]?.[cle] ?? defaut;

  // ─── Vue, recherche, tri ──────────────────────────────────────────────────
  const matieres = useMemo(() => {
    const noms = [...(programme?.matieres ?? []), ...autres].map(m => m.matiere);
    for (const b of Object.values(bases)) for (const m of b.matieres) if (!noms.includes(m.matiere) && m.notes.some(n => n.note !== null)) noms.push(m.matiere);
    return noms;
  }, [programme, autres, bases]);
  const [vue, setVue] = useState<string>('');
  const vueActive = vue || matieres[0] || BILAN;
  const [recherche, setRecherche] = useState('');
  const [tri, setTri] = useState<Tri>('defaut');
  const [ajout, setAjout] = useState(false);

  const moyenneVue = (a: AnneeCursus | undefined): number | null => {
    if (!a) return null;
    if (vueActive === BILAN) return moyennesDeduites(a).annuelle;
    const m = a.matieres.find(x => x.matiere === vueActive);
    return m ? moyenneMatiere(m) : null;
  };
  const lignes = aSaisir
    .filter(i => !recherche.trim() || sansAccents(`${i.nom} ${i.prenoms} ${i.matricule}`).includes(sansAccents(recherche.trim())))
    .map(i => ({ i, a: annee(i) }))
    .sort((x, y) => {
      if (tri === 'nom-asc' || tri === 'defaut') return nomComplet(x.i).localeCompare(nomComplet(y.i));
      if (tri === 'nom-desc') return nomComplet(y.i).localeCompare(nomComplet(x.i));
      const mx = moyenneVue(x.a) ?? -1, my = moyenneVue(y.a) ?? -1;
      return tri === 'moy-desc' ? my - mx : mx - my;
    });
  const anneesSaisies = aSaisir.map(annee).filter((a): a is AnneeCursus => !!a);
  const anneeScolaire = anneesSaisies[0]?.anneeScolaire;

  /** Rangs parmi les élèves de notre école saisis ici ; un élève venu d'ailleurs garde le sien. */
  const calculerLesRangs = () => {
    const ici = aSaisir.map(i => ({ i, a: annee(i) })).filter(x => x.a && !x.a.etablissement && aDesNotes(x.a));
    if (ici.length < 2) { toast({ title: 'Pas assez d\'élèves', description: 'Il faut au moins deux élèves de l\'école avec des notes.' }); return; }
    const remis = ici.map(x => ({ ...x.a!, rangAnnuel: null, periodes: x.a!.periodes.map(p => ({ ...p, rang: null })), matieres: x.a!.matieres.map(m => ({ ...m, notes: m.notes.map(n => ({ ...n, rang: null })) })) }));
    const classees = calculerRangs(remis);
    const ids = ici.map(x => x.i.candidat.studentProfileId);
    setBases(prev => {
      const n = { ...prev };
      ids.forEach((id, k) => { n[id] = { ...classees[k], decision: prev[id].decision }; });
      return n;
    });
    setSaisies(prev => {
      const n = { ...prev };
      ids.forEach(id => { if (n[id]) { n[id] = { ...n[id] }; for (const k of Object.keys(n[id])) if (k === 'rang' || k.startsWith('r|') || k.startsWith('pr|')) delete n[id][k]; } });
      return n;
    });
    planifier(ids);
    toast({ title: 'Rangs calculés', description: `Parmi ${ids.length} élèves de l'école.` });
  };

  const suivant = niveaux[niveaux.indexOf(niveau) + 1];
  const retour = () => navigate(`/examens/${session.id}?rubrique=dossiers`);

  const entree = (actif: boolean) =>
    `w-full text-left flex items-center gap-2 px-2.5 py-2 rounded-lg transition-all text-sm ${actif ? 'bg-primary text-primary-foreground font-medium shadow-sm' : 'hover:bg-muted text-foreground'}`;

  return (
    <div className="h-full flex">
      {/* ── Colonne des matières, comme la saisie des notes ── */}
      <div className="w-52 border-r flex-shrink-0 flex flex-col bg-muted/10 overflow-hidden">
        <div className="p-3 border-b bg-background flex-shrink-0">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Matières</p>
          <p className="text-xs text-muted-foreground mt-0.5 truncate">{nomClasse} · {niveau}{anneeScolaire ? ` ${anneeScolaire}` : ''}</p>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
          <button onClick={() => setVue(BILAN)} className={entree(vueActive === BILAN)}>
            <ClipboardList className={`h-3.5 w-3.5 flex-shrink-0 ${vueActive === BILAN ? '' : 'text-muted-foreground'}`} />
            <span className="truncate">Moyennes générales</span>
          </button>
          <div className="h-px bg-border my-1.5" />
          {matieres.map(m => {
            const actif = m === vueActive;
            const rempli = matiereComplete(anneesSaisies, m);
            const coef = coefficients.get(m) ?? anneesSaisies.flatMap(a => a.matieres).find(x => x.matiere === m)?.coefficient;
            return (
              <button key={m} onClick={() => setVue(m)} className={entree(actif)}>
                <div className={`w-2 h-2 rounded-full flex-shrink-0 ${rempli ? (actif ? 'bg-primary-foreground' : 'bg-green-500') : (actif ? 'bg-primary-foreground/40' : 'bg-muted-foreground/30')}`} />
                <span className="truncate">{m}</span>
                {coef !== null && coef !== undefined && (
                  <span className={`text-xs ml-auto flex-shrink-0 ${actif ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>×{coef}</span>
                )}
              </button>
            );
          })}
          <button onClick={() => setAjout(true)} className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
            <Plus className="h-3.5 w-3.5" />Autre matière
          </button>
        </div>
      </div>

      {/* ── Contenu ── */}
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
              <h1 className="text-2xl font-bold text-foreground">{vueActive === BILAN ? 'Moyennes générales, rang et décision' : vueActive}</h1>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <span className="text-sm text-muted-foreground min-w-[120px] text-right">
                {etat === 'saving' && <span className="animate-pulse">Enregistrement...</span>}
                {etat === 'saved' && <span className="flex items-center gap-1 justify-end text-green-600"><Check className="h-3.5 w-3.5" />Enregistré</span>}
                {etat === 'error' && <span className="flex items-center gap-1 justify-end text-destructive"><AlertCircle className="h-3.5 w-3.5" />Erreur</span>}
              </span>
              <Select value={niveau} onValueChange={choisirNiveau}>
                <SelectTrigger className="w-40 h-9 text-sm" aria-label="Classe"><SelectValue /></SelectTrigger>
                <SelectContent>{niveaux.map(n => <SelectItem key={n} value={n}>Classe de {n}</SelectItem>)}</SelectContent>
              </Select>
              {programmes.length > 1 && (
                <Select value={programme?.cle ?? ''} onValueChange={setProgrammeCle}>
                  <SelectTrigger className="w-44 h-9 text-sm"><SelectValue placeholder="Programme" /></SelectTrigger>
                  <SelectContent>{programmes.map(p => <SelectItem key={p.cle} value={p.cle}>Programme {p.libelle}</SelectItem>)}</SelectContent>
                </Select>
              )}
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
          ) : aSaisir.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center py-14 text-center">
                <CheckCircle2 className="h-12 w-12 text-green-500/60 mb-3" />
                <p className="font-medium">Rien à saisir</p>
                <p className="text-sm text-muted-foreground mt-1">Tous les élèves de {nomClasse} ont fait leur {niveau} dans SenClass.</p>
                {suivant
                  ? <Button className="mt-4 gap-1.5" onClick={() => choisirNiveau(suivant)}>Passer à la classe de {suivant}<ArrowRight className="h-4 w-4" /></Button>
                  : <Button variant="link" onClick={retour}>Retour aux dossiers scolaires</Button>}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <CardTitle className="text-base">
                    {aSaisir.length} élève{aSaisir.length > 1 ? 's' : ''} à saisir
                    {vueActive !== BILAN && coefficients.get(vueActive) != null && ` — Coefficient ${coefficients.get(vueActive)}`}
                  </CardTitle>
                  <div className="flex items-center gap-3 flex-wrap">
                    {vueActive === BILAN && (
                      <>
                        <div className="flex items-center gap-1.5">
                          <Label htmlFor="effectif-tous" className="text-xs text-muted-foreground whitespace-nowrap">Même effectif pour tous</Label>
                          <Input id="effectif-tous" inputMode="numeric" className="w-16 h-8 text-sm text-center" value={effectifTous} placeholder="-"
                            onChange={e => rangValide(e.target.value.trim()) && setEffectifTous(e.target.value.trim())} />
                          <Button variant="outline" size="sm" className="h-8" disabled={!effectifTous} onClick={remplirEffectif}>Remplir les cases vides</Button>
                        </div>
                        <Button variant="outline" size="sm" className="gap-1.5 h-8" onClick={calculerLesRangs}>
                          <Trophy className="h-3.5 w-3.5" />Calculer les rangs
                        </Button>
                      </>
                    )}
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input placeholder="Rechercher un élève..." value={recherche} onChange={e => setRecherche(e.target.value)} className="pl-8 w-48 h-8 text-sm" />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground" />
                      <Select value={tri} onValueChange={v => setTri(v as Tri)}>
                        <SelectTrigger className="w-40 h-8 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="defaut">Ordre par défaut</SelectItem>
                          <SelectItem value="nom-asc">Nom (A → Z)</SelectItem>
                          <SelectItem value="nom-desc">Nom (Z → A)</SelectItem>
                          <SelectItem value="moy-desc">Moyenne (↓)</SelectItem>
                          <SelectItem value="moy-asc">Moyenne (↑)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <span className="text-xs text-muted-foreground">Notes / 20</span>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="min-w-[160px]">Élève</TableHead>
                        {vueActive === BILAN && <TableHead className="min-w-[170px]">Établissement d'origine</TableHead>}
                        {vueActive === BILAN && <TableHead className="min-w-[80px] text-center">Effectif</TableHead>}
                        {Array.from({ length: nbPeriodes }, (_, p) => [
                          <TableHead key={`n${p}`} className="min-w-[96px] text-center">
                            {vueActive === BILAN ? `Moy. ${libellePeriode({ nbPeriodes }, p)}` : libellePeriode({ nbPeriodes }, p)}
                          </TableHead>,
                          <TableHead key={`r${p}`} className="min-w-[72px] text-center text-muted-foreground">Rang</TableHead>,
                        ])}
                        <TableHead className="min-w-[90px] text-center bg-muted/50">{vueActive === BILAN ? 'Moy. annuelle' : 'Moyenne'}</TableHead>
                        {vueActive === BILAN && <TableHead className="min-w-[80px] text-center">Rang annuel</TableHead>}
                        {vueActive === BILAN && <TableHead className="min-w-[190px]">Décision</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {lignes.length === 0 ? (
                        <TableRow><TableCell colSpan={20} className="text-center py-8 text-muted-foreground text-sm">Aucun élève trouvé pour « {recherche} »</TableCell></TableRow>
                      ) : lignes.map(({ i, a }) => {
                        if (!a) return null;
                        const b = bases[i.candidat.studentProfileId];
                        const d = moyennesDeduites(a);
                        const sit = situation(i);
                        const moy = moyenneVue(a);
                        return (
                          <TableRow key={i.candidat.id}>
                            <TableCell>
                              <div className="font-medium text-sm leading-tight">{i.nom}</div>
                              <div className="text-xs text-muted-foreground">{i.prenoms}</div>
                              {(a.etablissement || sit === 'document') && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {a.etablissement && vueActive !== BILAN && <Badge variant="outline" className="text-[10px] font-normal px-1.5 py-0">{a.etablissement}</Badge>}
                                  {sit === 'document' && <Badge variant="secondary" className="text-[10px] font-normal px-1.5 py-0 gap-1"><FileText className="h-2.5 w-2.5" />Livret déposé</Badge>}
                                </div>
                              )}
                            </TableCell>
                            {vueActive === BILAN ? (
                              <>
                                <TableCell>
                                  <Input className="h-8 text-sm" placeholder="Notre école" value={lu(i, 'etab', b?.etablissement ?? '')}
                                    onChange={e => changer(i, 'etab', e.target.value, false)} />
                                </TableCell>
                                <TableCell>
                                  <Input inputMode="numeric" className="w-16 text-center mx-auto h-8" aria-label="Effectif de sa classe"
                                    value={lu(i, 'eff', valeur(b?.effectif))} placeholder="-"
                                    onChange={e => changerRang(i, 'eff', e.target.value)} />
                                </TableCell>
                                {Array.from({ length: nbPeriodes }, (_, p) => [
                                  <TableCell key={`n${p}`}>
                                    <Input type="number" min="0" max="20" step="0.01" className="w-20 text-center mx-auto h-8"
                                      value={lu(i, `moy|${p}`, valeur(b?.periodes[p]?.moyenne))}
                                      placeholder={d.periodes[p] !== null ? formatNote(d.periodes[p]) : '-'}
                                      onChange={e => changer(i, `moy|${p}`, e.target.value)} />
                                  </TableCell>,
                                  <TableCell key={`r${p}`}>
                                    <Input inputMode="numeric" className="w-14 text-center mx-auto h-8" aria-label={`Rang ${libellePeriode({ nbPeriodes }, p)}`}
                                      value={lu(i, `pr|${p}`, valeur(b?.periodes[p]?.rang))} placeholder="-"
                                      onChange={e => changerRang(i, `pr|${p}`, e.target.value)} />
                                  </TableCell>,
                                ])}
                                <TableCell className="bg-muted/50">
                                  <Input type="number" min="0" max="20" step="0.01" className={`w-20 text-center mx-auto h-8 font-semibold ${couleur(d.annuelle)}`}
                                    value={lu(i, 'ann', valeur(b?.moyenneAnnuelle))}
                                    placeholder={d.annuelle !== null ? formatNote(d.annuelle) : '-'}
                                    onChange={e => changer(i, 'ann', e.target.value)} />
                                </TableCell>
                                <TableCell>
                                  <Input inputMode="numeric" className="w-14 text-center mx-auto h-8" aria-label="Rang annuel"
                                    value={lu(i, 'rang', valeur(b?.rangAnnuel))} placeholder="-"
                                    onChange={e => changerRang(i, 'rang', e.target.value)} />
                                </TableCell>
                                <TableCell>
                                  <Select value={lu(i, 'dec', '') || '__auto__'} onValueChange={v => changer(i, 'dec', v === '__auto__' ? '' : v, false)}>
                                    <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="__auto__">{a.decision ? `${a.decision} (auto)` : 'Automatique'}</SelectItem>
                                      <SelectItem value={ADMIS}>{ADMIS}</SelectItem>
                                      <SelectItem value={REDOUBLE}>{REDOUBLE}</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </TableCell>
                              </>
                            ) : (
                              <>
                                {Array.from({ length: nbPeriodes }, (_, p) => {
                                  const n = b?.matieres.find(m => m.matiere === vueActive)?.notes[p];
                                  return [
                                    <TableCell key={`n${p}`}>
                                      <Input type="number" min="0" max="20" step="0.25" className="w-20 text-center mx-auto h-8"
                                        aria-label={`Note ${libellePeriode({ nbPeriodes }, p)}`}
                                        value={lu(i, `n|${vueActive}|${p}`, valeur(n?.note))} placeholder="-"
                                        onChange={e => changer(i, `n|${vueActive}|${p}`, e.target.value)} />
                                    </TableCell>,
                                    <TableCell key={`r${p}`}>
                                      <Input inputMode="numeric" className="w-14 text-center mx-auto h-8"
                                        aria-label={`Rang ${libellePeriode({ nbPeriodes }, p)}`}
                                        value={lu(i, `r|${vueActive}|${p}`, valeur(n?.rang))} placeholder="-"
                                        onChange={e => changerRang(i, `r|${vueActive}|${p}`, e.target.value)} />
                                    </TableCell>,
                                  ];
                                })}
                                <TableCell className={`text-center font-semibold bg-muted/50 ${couleur(moy)}`}>{moy !== null ? formatNote(moy) : '-'}</TableCell>
                              </>
                            )}
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
                {vueActive === BILAN && (
                  <p className="text-xs text-muted-foreground mt-3">
                    Tapez la moyenne générale de chaque semestre telle qu'elle figure sur le bulletin : c'est elle qui compte, même si
                    l'ancienne école calcule autrement que SenClass. Laissée vide, la case affiche en gris la moyenne calculée à partir
                    des notes des matières. Le rang se lit sur l'effectif de la classe de l'élève.
                  </p>
                )}
              </CardContent>
            </Card>
          )}
          {aSaisir.length > 0 && suivant && (
            <div className="flex justify-end">
              <Button variant="outline" className="gap-1.5" onClick={() => choisirNiveau(suivant)}>
                Classe suivante : {suivant}<ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          )}
          {aSaisir.length > 0 && (
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" />
              Appréciations, avis du conseil et livret scanné : depuis le dossier de l'élève (rubrique Candidats).
            </p>
          )}
        </div>
      </div>

      <AjoutMatiere ouvert={ajout} onFermer={() => setAjout(false)} existantes={matieres}
        onAjouter={(m) => { setAutres(prev => [...prev, m]); setVue(m.matiere); }} />
    </div>
  );
};

/** Une matière absente du cursus (option de l'époque, autre école). */
const AjoutMatiere = ({ ouvert, onFermer, onAjouter, existantes }: {
  ouvert: boolean; onFermer: () => void; existantes: string[];
  onAjouter: (m: { matiere: string; coefficient: number | null }) => void;
}) => {
  const [nom, setNom] = useState('');
  const [coef, setCoef] = useState('');
  const valider = () => {
    const n = nom.trim();
    if (!n) return;
    if (existantes.some(e => sansAccents(e) === sansAccents(n))) { toast({ title: 'Cette matière est déjà dans la liste' }); return; }
    onAjouter({ matiere: n, coefficient: coef ? Number(coef) : null });
    setNom(''); setCoef(''); onFermer();
  };
  return (
    <Dialog open={ouvert} onOpenChange={o => !o && onFermer()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Ajouter une matière</DialogTitle></DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-2">
            <Label>Nom de la matière</Label>
            <Input placeholder="Ex: Espagnol" value={nom} onChange={e => setNom(e.target.value)} onKeyDown={e => e.key === 'Enter' && valider()} />
          </div>
          <div className="space-y-2">
            <Label>Coefficient</Label>
            <Input type="number" min="0.5" step="0.5" placeholder="Ex: 2" value={coef} onChange={e => setCoef(e.target.value)} />
          </div>
        </div>
        <DialogFooter><Button onClick={valider} className="w-full" disabled={!nom.trim()}>Ajouter</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default SaisieAnneeClasse;
