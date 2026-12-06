import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowDownRight, ArrowUpRight, BarChart3, CheckCircle2, ChevronRight, Info, Loader2, Search, Settings2,
  Landmark, ShieldAlert, Target, TrendingUp, Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useSchool } from '@/contexts/SchoolContext';
import { chargerResultatsPasses, type SessionExamen } from '@/hooks/useExamensNationaux';
import { calibrer, type Calibration } from '@/lib/examensResultats';
import { LIBELLE_EXAMEN, NIVEAU_EXAMEN, formatNote } from '@/lib/examens';
import {
  LIBELLE_RISQUE, assezDeNotes, decalagePourTaux, disciplinesDeLaClasse, distributionBrute, estimerParametres, preverEleve,
  frequenceAtteinte, tauxAttendu, tauxPourDecalage, type NiveauRisque, type Objectif, type ParametresEcole, type PrevisionEleve, type ReglagesPrevision,
} from '@/lib/examensPrevision';
import { observerEleve, periodesComptees } from '@/lib/examensPrevisionDonnees';
import { TAUX_NATIONAL, TAUX_SERIE_BAC, normaliserSerie, repereNational, tauxVise, type RepereNational } from '@/lib/examensReperesNationaux';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import { nomComplet, type DonneesSession, type InfosCandidat } from './infosCandidat';

// ═══════════════════════════════════════════════════════════════════════════
// PRÉVISIONS — chances d'être admis, élève par élève et pour la classe
// (cahier des charges §5). Le calcul est dans src/lib/examensPrevision.ts.
//
// Une ESTIMATION, aide au suivi pédagogique : rien n'est montré aux élèves ni
// aux familles. Les réglages (seuils, poids) se font ici, dans le module.
// ═══════════════════════════════════════════════════════════════════════════

const pct = (p: number) => `${Math.round(p * 100)} %`;
const signe = (v: number) => `${v > 0 ? '+' : ''}${formatNote(v)}`;

const STYLE_RISQUE: Record<NiveauRisque, { badge: string; barre: string; carte: string; icone: React.ElementType }> = {
  danger: { badge: 'bg-red-100 text-red-700 border-red-200 hover:bg-red-100', barre: 'bg-red-500', carte: 'text-red-600 bg-red-500/10', icone: ShieldAlert },
  surveiller: { badge: 'bg-amber-100 text-amber-700 border-amber-200 hover:bg-amber-100', barre: 'bg-amber-500', carte: 'text-amber-600 bg-amber-500/10', icone: AlertTriangle },
  bonne: { badge: 'bg-green-100 text-green-700 border-green-200 hover:bg-green-100', barre: 'bg-green-500', carte: 'text-green-600 bg-green-500/10', icone: CheckCircle2 },
};

export interface LignePrevision { info: InfosCandidat; prevision: PrevisionEleve }
type Ligne = LignePrevision;

/** Le repère national d'un groupe de candidats (une série), et ce qu'il a changé. */
export interface AncrageGroupe {
  cle: string;
  repere: RepereNational;
  /** Part du repère retenue. */
  poids: number;
  /** Taux d'après les seules notes de l'école, et taux visé. */
  tauxEcole: number;
  tauxVise: number;
  effectif: number;
}

/**
 * Le calcul tourne par petits paquets d'élèves : l'écran reste utilisable
 * pendant ce temps. Il est d'abord ajusté sur les résultats officiels des
 * sessions précédentes (couche 4), quand il y en a assez ; puis chaque série
 * est tirée vers son taux national (couche 5), pour la part réglée, divisée
 * par 1 + le nombre de sessions passées dont l'école a saisi les résultats.
 */
export const usePrevisions = (session: SessionExamen, infos: Map<string, InfosCandidat>, pret: boolean) => {
  const { school } = useAuth();
  const { students, subjects, grades, gradePeriods, getSubjectSettings } = useSchool();
  const [lignes, setLignes] = useState<Ligne[] | null>(null);
  const [avancement, setAvancement] = useState(0);
  // undefined = en cours de lecture ; null = rien à apprendre.
  const [calibration, setCalibration] = useState<Calibration | null | undefined>(undefined);
  const [sessionsConnues, setSessionsConnues] = useState(0);
  const [ancrages, setAncrages] = useState<AncrageGroupe[]>([]);
  const [echelle, setEchelle] = useState<ParametresEcole['echelle'] | null>(null);
  const reglages = session.reglages.prevision;

  useEffect(() => {
    if (!school?.id) return;
    let annule = false;
    chargerResultatsPasses(school.id, session.type, session.id)
      .then(r => {
        if (annule) return;
        setSessionsConnues(r.length);
        setCalibration(calibrer(r.flatMap(x => x.resultats), reglages.seuilAdmission));
      })
      .catch(() => { if (!annule) { setSessionsConnues(0); setCalibration(null); } });
    return () => { annule = true; };
  }, [school?.id, session.type, session.id, reglages.seuilAdmission]);

  useEffect(() => {
    if (!pret || calibration === undefined) return;
    let annule = false;
    setLignes(null);
    setAvancement(0);
    const periodes = periodesComptees(gradePeriods, session.anneeScolaire, session.reglages.examensBlancs);
    const donnees = { subjects, grades, gradePeriods, getSubjectSettings };
    const candidats = [...infos.values()].filter(i => i.candidat.studentEnrollmentId && i.classId);
    const classes = new Set(candidats.map(i => i.classId!));

    // Paramètres mesurés sur toutes les notes des classes d'examen (candidats ou non).
    const parInscription = new Map(candidats.map(i => [i.candidat.studentEnrollmentId!, i]));
    const observes = students.filter(s => s.classId && classes.has(s.classId)).map(s => {
      const info = parInscription.get(s.id);
      return { s, info, ...observerEleve({ enrollmentId: s.id, classId: s.classId!, type: session.type, periodes, donnees, lignes: info?.lignes ?? [] }) };
    });
    const parametres = estimerParametres(observes.map(o => o.eleve));
    const aPrevoir = observes.filter((o): o is typeof o & { info: InfosCandidat } => !!o.info);
    const cal = calibration ?? { decalage: 0, echelle: 1 };
    const poids = reglages.poidsNational / (1 + sessionsConnues);
    const cleGroupe = (i: InfosCandidat) => (session.type === 'bac' ? normaliserSerie(i.serie) ?? '' : '');

    (async () => {
      // 1) Repère national : un décalage par série, pour que son taux prévu
      //    se rapproche du taux national de la série.
      const decalages = new Map<string, number>();
      const groupes: AncrageGroupe[] = [];
      if (poids > 0) {
        const parGroupe = new Map<string, { moyenne: number; ecart: number }[]>();
        for (let k = 0; k < aPrevoir.length; k++) {
          if (annule) return;
          const o = aPrevoir[k];
          if (!assezDeNotes(o.eleve.matieres)) continue;
          const d = distributionBrute(o.eleve, parametres, reglages);
          const g = parGroupe.get(cleGroupe(o.info)) ?? [];
          g.push({ moyenne: d.moyenne + cal.decalage, ecart: d.ecart * cal.echelle });
          parGroupe.set(cleGroupe(o.info), g);
          if (k % 8 === 7) { setAvancement(0.3 * (k + 1) / aPrevoir.length); await new Promise(r => setTimeout(r, 0)); }
        }
        for (const [cle, dists] of parGroupe) {
          const repere = repereNational(session.type, cle || null);
          const tauxEcole = tauxPourDecalage(dists, reglages.seuilAdmission, 0);
          const vise = tauxVise(tauxEcole, repere.taux, poids);
          decalages.set(cle, decalagePourTaux(dists, reglages.seuilAdmission, vise));
          groupes.push({ cle, repere, poids, tauxEcole, tauxVise: vise, effectif: dists.length });
        }
      }
      // 2) Le calcul complet, avec l'ajustement de l'école et celui de la série.
      const debut = poids > 0 ? 0.3 : 0;
      const sortie: Ligne[] = [];
      for (let k = 0; k < aPrevoir.length; k++) {
        if (annule) return;
        const o = aPrevoir[k];
        const ajustement = { decalage: cal.decalage + (decalages.get(cleGroupe(o.info)) ?? 0), echelle: cal.echelle };
        sortie.push({ info: o.info, prevision: preverEleve(o.eleve, parametres, reglages, { mentions: session.type === 'bac', anneesFournies: o.anneesFournies, ajustement }) });
        if (k % 4 === 3) { setAvancement(debut + (1 - debut) * (k + 1) / aPrevoir.length); await new Promise(r => setTimeout(r, 0)); }
      }
      if (!annule) { setAncrages(groupes); setEchelle(parametres.echelle); setLignes(sortie); setAvancement(1); }
    })();
    return () => { annule = true; };
  }, [pret, infos, students, subjects, grades, gradePeriods, getSubjectSettings, session.anneeScolaire, session.type, session.reglages.examensBlancs, reglages, calibration, sessionsConnues]);

  return { lignes, avancement, calibration, ancrages, echelle };
};

export const PrevisionsSession = ({ session, infos, donnees, cursusLoading }: {
  session: SessionExamen; infos: Map<string, InfosCandidat>; donnees: DonneesSession; cursusLoading: boolean;
}) => {
  const { lignes, avancement, calibration, ancrages, echelle } = usePrevisions(session, infos, !cursusLoading);
  const reglages = session.reglages.prevision;
  const [classe, setClasse] = useState('toutes');
  const [filtre, setFiltre] = useState<NiveauRisque | 'insuffisant' | null>(null);
  const [recherche, setRecherche] = useState('');
  const [fiche, setFiche] = useState<Ligne | null>(null);
  const [reglagesOuverts, setReglagesOuverts] = useState(false);

  const classes = useMemo(() => {
    const m = new Map<string, string>();
    for (const i of infos.values()) if (i.classId) m.set(i.classId, i.classe ?? '');
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [infos]);

  const dansClasse = (lignes ?? []).filter(l => classe === 'toutes' || l.info.classId === classe);
  const taux = tauxAttendu(dansClasse.map(l => l.prevision));
  const compte = (n: NiveauRisque) => dansClasse.filter(l => l.prevision.niveau === n).length;
  const insuffisants = dansClasse.filter(l => !l.prevision.suffisant).length;
  const disciplines = disciplinesDeLaClasse(dansClasse.map(l => l.prevision), reglages);
  const signalees = disciplines.filter(d => d.signalee);
  const nomClasse = (id: string) => classes.find(c => c[0] === id)?.[1] ?? '';

  const affichees = dansClasse
    .filter(l => !filtre || (filtre === 'insuffisant' ? !l.prevision.suffisant : l.prevision.niveau === filtre))
    .filter(l => !recherche.trim() || nomComplet(l.info).toLowerCase().includes(recherche.trim().toLowerCase()))
    .sort((a, b) => Number(b.prevision.suffisant) - Number(a.prevision.suffisant) || a.prevision.pAdmis - b.prevision.pAdmis);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-xl font-bold text-foreground">Prévisions</h2>
          <p className="text-sm text-muted-foreground mt-0.5 max-w-2xl">
            Chances estimées d'être admis au {LIBELLE_EXAMEN[session.type]}, d'après chaque devoir, composition et examen blanc de la
            {' '}{NIVEAU_EXAMEN[session.type]}, et les années passées fournies. Une aide au suivi, jamais une décision : rien n'est montré aux élèves ni aux familles.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={classe} onValueChange={setClasse}>
            <SelectTrigger className="w-44 h-9 text-sm" aria-label="Classe"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="toutes">Toutes les classes</SelectItem>
              {classes.map(([id, nom]) => <SelectItem key={id} value={id}>{nom}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" className="gap-1.5 h-9" onClick={() => setReglagesOuverts(true)}>
            <Settings2 className="h-4 w-4" />Réglages
          </Button>
        </div>
      </div>

      {!lignes ? (
        <Card>
          <CardContent className="py-14 flex flex-col items-center gap-3 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
            <p className="text-sm">{cursusLoading ? 'Lecture des bulletins des années passées…' : `Calcul des prévisions… ${Math.round(avancement * 100)} %`}</p>
            {!cursusLoading && <Progress value={avancement * 100} className="w-64 h-1.5" />}
          </CardContent>
        </Card>
      ) : lignes.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-14 text-muted-foreground">
            <Users className="h-12 w-12 mb-3 opacity-40" />
            <p>Aucun candidat inscrit cette année dans une classe de l'école</p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* ── Chiffres clés ── */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-2 text-sm text-muted-foreground"><TrendingUp className="h-4 w-4" />Taux de réussite attendu</div>
                <p className="text-3xl font-bold mt-1">{taux.effectif ? pct(taux.taux) : '—'}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {taux.effectif ? `entre ${taux.fourchette[0]} et ${taux.fourchette[1]} admis sur ${taux.effectif}` : 'pas assez de notes'}
                </p>
              </CardContent>
            </Card>
            {(['danger', 'surveiller', 'bonne'] as NiveauRisque[]).map(n => {
              const S = STYLE_RISQUE[n];
              const actif = filtre === n;
              return (
                <button key={n} onClick={() => setFiltre(actif ? null : n)} className="text-left">
                  <Card className={`h-full transition-all hover:shadow-md ${actif ? 'ring-2 ring-primary' : ''}`}>
                    <CardContent className="p-4 flex items-start justify-between">
                      <div>
                        <p className="text-sm text-muted-foreground">{LIBELLE_RISQUE[n]}</p>
                        <p className="text-3xl font-bold mt-1">{compte(n)}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {n === 'danger' ? `moins de ${pct(reglages.seuilDanger)} de chances` : n === 'bonne' ? `plus de ${pct(reglages.seuilBonneVoie)}` : `de ${pct(reglages.seuilDanger)} à ${pct(reglages.seuilBonneVoie)}`}
                        </p>
                      </div>
                      <div className={`p-2 rounded-lg ${S.carte}`}><S.icone className="h-5 w-5" /></div>
                    </CardContent>
                  </Card>
                </button>
              );
            })}
          </div>

          {/* ── Matières qui mettent la classe en danger ── */}
          {signalees.length > 0 && (
            <Card className="border-amber-200">
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-500" />Matières qui mettent la classe en danger</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {signalees.slice(0, 6).map(d => (
                  <div key={`${d.classId}|${d.cle}`} className="flex items-start gap-3 rounded-lg bg-amber-50 px-3 py-2.5 text-sm">
                    <div className="flex-1">
                      <span className="font-semibold">{d.nom}</span> en {nomClasse(d.classId)} : {pct(d.partSous10)} des élèves sous 10,
                      {' '}coef. {d.coefficient}, moyenne de la classe {formatNote(d.moyenneClasse)}.
                      {d.impact >= 0.5 && <> Renforcer cette matière ferait passer environ <strong>{Math.round(d.impact)} élève{Math.round(d.impact) > 1 ? 's' : ''}</strong> au-dessus du seuil.</>}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* ── Élèves, du plus fragile au plus solide ── */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <CardTitle className="text-base">
                  {affichees.length} candidat{affichees.length > 1 ? 's' : ''}
                  {filtre && <Badge variant="secondary" className="ml-2 font-normal cursor-pointer" onClick={() => setFiltre(null)}>
                    {filtre === 'insuffisant' ? 'Pas assez de notes' : LIBELLE_RISQUE[filtre]} ✕
                  </Badge>}
                </CardTitle>
                <div className="flex items-center gap-3">
                  {insuffisants > 0 && (
                    <button onClick={() => setFiltre(filtre === 'insuffisant' ? null : 'insuffisant')} className="text-xs text-muted-foreground hover:text-foreground underline-offset-2 hover:underline">
                      {insuffisants} sans assez de notes
                    </button>
                  )}
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input placeholder="Rechercher un élève..." value={recherche} onChange={e => setRecherche(e.target.value)} className="pl-8 w-48 h-8 text-sm" />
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
                      <TableHead className="min-w-[180px]">Chances d'être admis</TableHead>
                      {reglages.seuilSecondTour !== null && <TableHead className="text-center">2nd tour</TableHead>}
                      <TableHead className="text-center min-w-[130px]">Moyenne attendue</TableHead>
                      {session.type === 'bac' && <TableHead>Mention probable</TableHead>}
                      <TableHead className="text-center">Évolution</TableHead>
                      <TableHead>Situation</TableHead>
                      <TableHead className="w-8" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {affichees.length === 0 ? (
                      <TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground text-sm">Aucun candidat</TableCell></TableRow>
                    ) : affichees.map(l => {
                      const p = l.prevision;
                      const S = p.niveau ? STYLE_RISQUE[p.niveau] : null;
                      const evol = p.pPrecedente === null ? null : Math.round((p.pAdmis - p.pPrecedente) * 100);
                      return (
                        <TableRow key={l.info.candidat.id} className="cursor-pointer" onClick={() => setFiche(l)}>
                          <TableCell>
                            <div className="font-medium text-sm leading-tight">{l.info.nom}</div>
                            <div className="text-xs text-muted-foreground">{l.info.prenoms}</div>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">{l.info.classe}</TableCell>
                          <TableCell>
                            {p.suffisant ? (
                              <div className="flex items-center gap-2">
                                <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                                  <div className={`h-full rounded-full ${S?.barre}`} style={{ width: `${Math.round(p.pAdmis * 100)}%` }} />
                                </div>
                                <span className="text-sm font-semibold w-11 text-right">{pct(p.pAdmis)}</span>
                              </div>
                            ) : <span className="text-xs text-muted-foreground italic">Pas assez de notes</span>}
                          </TableCell>
                          {p.pSecondTour !== null && <TableCell className="text-center text-sm">{p.suffisant ? pct(p.pSecondTour) : '—'}</TableCell>}
                          <TableCell className="text-center">
                            {p.suffisant ? (
                              <>
                                <div className={`text-sm font-semibold ${p.moyenneAttendue >= reglages.seuilAdmission ? 'text-green-600' : 'text-red-500'}`}>{formatNote(p.moyenneAttendue)}</div>
                                <div className="text-[11px] text-muted-foreground">{formatNote(p.intervalle[0])} – {formatNote(p.intervalle[1])}</div>
                              </>
                            ) : '—'}
                          </TableCell>
                          {session.type === 'bac' && <TableCell className="text-sm">{p.suffisant ? p.mention : '—'}</TableCell>}
                          <TableCell className="text-center text-sm">
                            {p.suffisant && evol !== null && evol !== 0 ? (
                              <span className={`inline-flex items-center gap-0.5 ${evol > 0 ? 'text-green-600' : 'text-red-500'}`}>
                                {evol > 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}{evol > 0 ? '+' : ''}{evol} pts
                              </span>
                            ) : <span className="text-muted-foreground">—</span>}
                          </TableCell>
                          <TableCell>{p.niveau && <Badge variant="outline" className={`font-normal ${S?.badge}`}>{LIBELLE_RISQUE[p.niveau]}</Badge>}</TableCell>
                          <TableCell><ChevronRight className="h-4 w-4 text-muted-foreground" /></TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              <p className="text-xs text-muted-foreground mt-3 flex items-start gap-1.5">
                <Info className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
                Taux de la classe = somme des chances de chaque élève. Évolution : écart avec l'estimation faite sans la dernière période notée.
                Coefficients du bulletin ; matières facultatives non comptées.
              </p>
              {echelle && (echelle.devoir !== 0 || echelle.composition !== 0) && (
                <p className="text-xs text-muted-foreground mt-1 flex items-start gap-1.5">
                  <TrendingUp className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
                  Notes ramenées au niveau {echelle.reference === 'blanc' ? 'des examens blancs' : 'des compositions'} :
                  {' '}devoirs {signe(echelle.devoir)} pt{echelle.reference === 'blanc' ? <>, compositions {signe(echelle.composition)} pt</> : null} (écart mesuré dans l'école).
                </p>
              )}
              <p className="text-xs text-muted-foreground mt-1 flex items-start gap-1.5">
                <TrendingUp className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
                {calibration
                  ? <>Ajustée sur {calibration.n} résultats officiels des sessions précédentes : écart école/examen {signe(calibration.decalage)} pt.</>
                  : <>Pas encore de résultats officiels de l'école pour l'ajuster (il en faut au moins 20).</>}
              </p>
              {ancrages.map(a => (
                <p key={a.cle} className="text-xs text-muted-foreground mt-1 flex items-start gap-1.5">
                  <Landmark className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
                  {a.cle ? `Série ${a.cle}` : LIBELLE_EXAMEN[session.type]} : {pct(a.repere.taux)} au national ({a.repere.libelle}).
                  {' '}D'après les notes seules {pct(a.tauxEcole)}, taux prévu {pct(a.tauxVise)} (repère compté pour {pct(a.poids)}).
                </p>
              ))}
            </CardContent>
          </Card>
        </>
      )}

      <FichePrevision ligne={fiche} onFermer={() => setFiche(null)} session={session} reglages={reglages} />
      <ReglagesDialog ouvert={reglagesOuverts} onFermer={() => setReglagesOuverts(false)} session={session} donnees={donnees} />
    </div>
  );
};

/** La fiche d'un élève : sur quoi repose l'estimation, ses matières, ce qu'il faut renforcer. */
const FichePrevision = ({ ligne, onFermer, session, reglages }: {
  ligne: Ligne | null; onFermer: () => void; session: SessionExamen; reglages: ReglagesPrevision;
}) => {
  if (!ligne) return null;
  const p = ligne.prevision;
  const S = p.niveau ? STYLE_RISQUE[p.niveau] : null;
  return (
    <Dialog open onOpenChange={o => !o && onFermer()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{nomComplet(ligne.info)}</DialogTitle>
          <DialogDescription>{ligne.info.classe} · estimation pour le {LIBELLE_EXAMEN[session.type]} {session.anneeScolaire.split('-')[1]}</DialogDescription>
        </DialogHeader>

        {p.suffisant ? (
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Chances d'être admis</p>
              <p className="text-2xl font-bold">{pct(p.pAdmis)}</p>
              {p.niveau && <Badge variant="outline" className={`mt-1 font-normal ${S?.badge}`}>{LIBELLE_RISQUE[p.niveau]}</Badge>}
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Moyenne attendue</p>
              <p className="text-2xl font-bold">{formatNote(p.moyenneAttendue)}</p>
              <p className="text-xs text-muted-foreground">entre {formatNote(p.intervalle[0])} et {formatNote(p.intervalle[1])}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">{session.type === 'bac' ? 'Mention probable' : 'Seuil d\'admission'}</p>
              <p className="text-2xl font-bold">{session.type === 'bac' ? p.mention : formatNote(reglages.seuilAdmission)}</p>
              {p.pSecondTour !== null && <p className="text-xs text-muted-foreground">2nd tour : {pct(p.pSecondTour)}</p>}
            </div>
          </div>
        ) : (
          <div className="rounded-lg bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">
            Pas assez de notes cette année pour donner un pourcentage : moins de deux notes dans plus de la moitié des matières.
          </div>
        )}

        <p className="text-xs text-muted-foreground flex items-center gap-1.5">
          <BarChart3 className="h-3.5 w-3.5" />
          Repose sur {p.base.nbNotes} note{p.base.nbNotes > 1 ? 's' : ''} dans {p.base.nbMatieres} matière{p.base.nbMatieres > 1 ? 's' : ''}
          {' · '}{p.base.anneesFournies ? `${p.base.anneesFournies} année${p.base.anneesFournies > 1 ? 's' : ''} passée${p.base.anneesFournies > 1 ? 's' : ''}` : 'aucune année passée'}
          {' · '}{p.base.avecBlanc ? 'avec examen blanc' : 'sans examen blanc'}
        </p>
        {p.suffisant && Math.abs(p.regularite - 1) >= 0.2 && (
          <p className="text-xs text-muted-foreground">
            {p.regularite > 1
              ? <>Notes irrégulières : elles varient {formatNote(Math.sqrt(p.regularite))} fois plus que celles des autres élèves. Le jour de l'examen peut aller bien au-dessus ou bien en dessous de son niveau.</>
              : <>Notes régulières : le jour de l'examen devrait rester proche de son niveau.</>}
          </p>
        )}

        {p.objectif && <ObjectifEleve objectif={p.objectif} />}

        <div>
          <p className="text-sm font-semibold mb-2">Niveau estimé par matière</p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Matière</TableHead>
                <TableHead className="text-center">Coef.</TableHead>
                <TableHead className="text-center">Niveau estimé</TableHead>
                <TableHead className="text-center">Notes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...p.matieres].sort((a, b) => b.coefficient - a.coefficient).map(m => (
                <TableRow key={m.cle}>
                  <TableCell className="text-sm">{m.nom}</TableCell>
                  <TableCell className="text-center text-sm">{m.coefficient}</TableCell>
                  <TableCell className={`text-center text-sm font-semibold ${m.moyenne >= 10 ? 'text-green-600' : 'text-red-500'}`}>
                    {formatNote(m.moyenne)} <span className="text-xs font-normal text-muted-foreground">± {formatNote(1.28 * Math.sqrt(m.variance))}</span>
                  </TableCell>
                  <TableCell className="text-center text-sm text-muted-foreground">{m.nbNotes}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="text-[11px] text-muted-foreground mt-2">
            Le niveau estimé part de la moyenne de la classe et se rapproche des notes de l'élève à mesure qu'il en a : une seule mauvaise note ne suffit pas à le classer en danger.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
};

/** « Atteinte 1 fois sur 3 », « la plupart du temps »… : ce que l'effort demandé représente pour l'élève. */
const libelleEffort = (effort: number): string => {
  const f = frequenceAtteinte(effort);
  if (f >= 0.5) return 'son niveau actuel';
  const n = Math.round(1 / f);
  return n > 50 ? 'presque jamais atteinte' : `atteinte 1 fois sur ${n}`;
};

/** Le palier à viser, les autres paliers, et le chemin : la note à viser dans chaque matière. */
const ObjectifEleve = ({ objectif }: { objectif: Objectif }) => {
  const vise = objectif.paliers[objectif.vise];
  const chemin = [...vise.chemin].sort((a, b) => b.apport - a.apport);
  const priorites = new Set(chemin.filter(x => x.cible - x.niveau >= 0.25).slice(0, 3).map(x => x.cle));
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <Target className="h-4 w-4 text-primary" />
        <p className="text-sm font-semibold">Objectif : {vise.nom} ({formatNote(vise.seuil)} de moyenne)</p>
        <Badge variant="outline" className="font-normal">chances actuelles {pct(vise.chances)}</Badge>
      </div>

      {objectif.compromis && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Même au mieux de ses bons jours dans toutes les matières, sa moyenne serait de {formatNote(objectif.moyenneMax)} :
          {' '}ce palier demande plus que ce que ses notes montrent. Les notes ci-dessous sont le maximum réaliste ; il faut aussi viser le second tour.
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {objectif.paliers.map((x, i) => (
          <Badge key={x.nom} variant={i === objectif.vise ? 'default' : 'secondary'} className="font-normal">
            {x.nom} · {pct(x.chances)}{!x.atteignable && i !== objectif.vise ? ' · hors de portée' : ''}
          </Badge>
        ))}
      </div>

      {chemin.length === 0 ? (
        <p className="text-sm text-muted-foreground">Sa moyenne attendue atteint déjà ce palier : garder son niveau dans chaque matière.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Matière</TableHead>
              <TableHead className="text-center">Coef.</TableHead>
              <TableHead className="text-center">Niveau</TableHead>
              <TableHead className="text-center">À viser</TableHead>
              <TableHead>Cette note est</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {chemin.map(x => (
              <TableRow key={x.cle} className={priorites.has(x.cle) ? 'bg-primary/5' : undefined}>
                <TableCell className="text-sm">{priorites.has(x.cle) ? <strong>{x.nom}</strong> : x.nom}</TableCell>
                <TableCell className="text-center text-sm">{x.coefficient}</TableCell>
                <TableCell className="text-center text-sm">{formatNote(x.niveau)}</TableCell>
                <TableCell className="text-center text-sm font-semibold">{formatNote(x.cible)}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{libelleEffort(x.effort)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <p className="text-[11px] text-muted-foreground">
        Le chemin le plus probable vers ce palier, d'après ses notes : chaque note visée est une note qu'il atteint déjà au moins de temps en temps.
        En gras, les matières qui apportent le plus.
      </p>
    </div>
  );
};

/** Réglages de la prévision, dans le module. */
const ReglagesDialog = ({ ouvert, onFermer, session, donnees }: {
  ouvert: boolean; onFermer: () => void; session: SessionExamen; donnees: DonneesSession;
}) => {
  const r = session.reglages.prevision;
  const initial = () => ({
    seuilAdmission: String(r.seuilAdmission).replace('.', ','),
    seuilSecondTour: r.seuilSecondTour === null ? '' : String(r.seuilSecondTour).replace('.', ','),
    poidsAnterieur: String(Math.round(r.poidsAnterieur * 100)),
    seuilDanger: String(Math.round(r.seuilDanger * 100)),
    seuilBonneVoie: String(Math.round(r.seuilBonneVoie * 100)),
    partFaibleSignalee: String(Math.round(r.partFaibleSignalee * 100)),
    poidsNational: String(Math.round(r.poidsNational * 100)),
    foisSur: String(Math.round(1 / r.frequenceAtteignable)),
  });
  const [b, setB] = useState(initial);
  const [enCours, setEnCours] = useState(false);
  useEffect(() => { if (ouvert) setB(initial()); }, [ouvert]); // eslint-disable-line react-hooks/exhaustive-deps

  const nombre = (v: string) => Number(v.replace(',', '.'));
  const champ = (cle: keyof typeof b, libelle: string, aide: string, suffixe: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={cle}>{libelle}</Label>
      <div className="flex items-center gap-2">
        <Input id={cle} inputMode="decimal" className="w-24" value={b[cle]} onChange={e => setB({ ...b, [cle]: e.target.value })} />
        <span className="text-sm text-muted-foreground">{suffixe}</span>
      </div>
      <p className="text-xs text-muted-foreground">{aide}</p>
    </div>
  );

  const enregistrer = async () => {
    const v = {
      seuilAdmission: nombre(b.seuilAdmission),
      seuilSecondTour: b.seuilSecondTour.trim() === '' ? null : nombre(b.seuilSecondTour),
      poidsAnterieur: nombre(b.poidsAnterieur) / 100,
      seuilDanger: nombre(b.seuilDanger) / 100,
      seuilBonneVoie: nombre(b.seuilBonneVoie) / 100,
      partFaibleSignalee: nombre(b.partFaibleSignalee) / 100,
      poidsNational: nombre(b.poidsNational) / 100,
      frequenceAtteignable: 1 / nombre(b.foisSur),
    };
    const erreurs: string[] = [];
    if (!(v.seuilAdmission > 0 && v.seuilAdmission <= 20)) erreurs.push('La moyenne d\'admission doit être entre 0 et 20.');
    if (v.seuilSecondTour !== null && !(v.seuilSecondTour > 0 && v.seuilSecondTour < v.seuilAdmission)) erreurs.push('Le second tour doit commencer sous la moyenne d\'admission.');
    if (!(v.poidsAnterieur >= 0 && v.poidsAnterieur <= 0.9)) erreurs.push('Le poids des années passées doit être entre 0 et 90 %.');
    if (!(v.seuilDanger >= 0 && v.seuilBonneVoie <= 1 && v.seuilDanger <= v.seuilBonneVoie)) erreurs.push('« En danger » doit être sous « En bonne voie », entre 0 et 100 %.');
    if (!(v.partFaibleSignalee > 0 && v.partFaibleSignalee <= 1)) erreurs.push('La part d\'élèves faibles doit être entre 1 et 100 %.');
    if (!(v.poidsNational >= 0 && v.poidsNational <= 1)) erreurs.push('Le poids du taux national doit être entre 0 et 100 %.');
    if (!(nombre(b.foisSur) >= 2 && nombre(b.foisSur) <= 100)) erreurs.push('« Atteignable » : entre 1 fois sur 2 et 1 fois sur 100.');
    if (erreurs.length) { toast({ title: 'Réglages incorrects', description: erreurs.join(' '), variant: 'destructive' }); return; }
    setEnCours(true);
    try {
      await donnees.modifierReglages({ ...session.reglages, prevision: v });
      toast({ title: 'Réglages enregistrés', description: 'Les prévisions sont recalculées.' });
      onFermer();
    } catch (e) {
      toast({ title: 'Erreur', description: (e as Error).message, variant: 'destructive' });
    } finally { setEnCours(false); }
  };

  return (
    <Dialog open={ouvert} onOpenChange={o => !o && onFermer()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Réglages des prévisions</DialogTitle>
          <DialogDescription>Propres à cette session. Les valeurs proposées se modifient librement.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4 pt-1">
          {champ('seuilAdmission', 'Moyenne d\'admission', 'Admis au premier tour à partir de cette moyenne.', '/ 20')}
          {champ('seuilSecondTour', 'Second tour à partir de', 'Laisser vide pour ne pas calculer le second tour.', '/ 20')}
          {champ('poidsAnterieur', 'Poids des années passées', 'Part des années fournies dans le niveau estimé.', '%')}
          {champ('partFaibleSignalee', 'Matière signalée au-delà de', 'Part des élèves sous 10 dans la matière.', '%')}
          {champ('seuilDanger', '« En danger » sous', 'Chances d\'être admis.', '%')}
          {champ('seuilBonneVoie', '« En bonne voie » au-dessus de', 'Entre les deux : « À surveiller ».', '%')}
          {champ('foisSur', 'Note atteignable si atteinte 1 fois sur', 'Pour l\'objectif conseillé : on ne vise que des notes que l\'élève atteint déjà au moins aussi souvent.', '')}
          {champ('poidsNational', 'Poids du taux national', 'Part du taux national de la série dans le taux prévu. Divisée par 2, 3… après 1, 2… sessions de résultats de l\'école. 0 = ignoré.', '%')}
        </div>
        <TauxNationaux type={session.type} />
        <DialogFooter>
          <Button variant="outline" onClick={onFermer}>Annuler</Button>
          <Button onClick={enregistrer} disabled={enCours}>{enCours && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/** Les taux nationaux connus, avec leur année : ce que la prévision prend comme repère. */
const TauxNationaux = ({ type }: { type: SessionExamen['type'] }) => {
  const annees = Object.entries(TAUX_NATIONAL[type]).sort((a, b) => Number(a[0]) - Number(b[0]));
  return (
    <div className="rounded-lg border p-3 space-y-2">
      <p className="text-sm font-medium flex items-center gap-1.5"><Landmark className="h-4 w-4" />Taux de réussite national au {LIBELLE_EXAMEN[type]}</p>
      <div className="flex flex-wrap gap-1.5">
        {annees.map(([a, t]) => <Badge key={a} variant="secondary" className="font-normal">{a} : {pct(t)}</Badge>)}
      </div>
      {type === 'bac' && (
        <>
          <p className="text-xs text-muted-foreground">Par série (2024 / 2025) :</p>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(TAUX_SERIE_BAC).map(([k, t]) => (
              <Badge key={k} variant="outline" className="font-normal">{k} : {Object.values(t).map(pct).join(' / ')}</Badge>
            ))}
          </div>
        </>
      )}
      <p className="text-[11px] text-muted-foreground">
        Résultats définitifs. Sources : ministère de l'Enseignement supérieur (MESRI), ministère de l'Éducation nationale, DEXCO, ANSD, COSYDEP.
      </p>
    </div>
  );
};
