import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useSchool } from '@/contexts/SchoolContext';
import { useSchoolYear } from '@/contexts/SchoolYearContext';
import { chargerCursus } from '@/lib/chargementCursus';
import { nomDuCompte } from '@/lib/nomCompte';
import { lirePiecesCandidat, type PieceCandidat } from '@/lib/examensPieces';
import { lireResultat, type ResultatCandidat } from '@/lib/examensResultats';
import {
  lireReglagesSession, ligneDepuisAnnee,
  type AnneeCursus, type ReglagesSession, type TypeExamen,
} from '@/lib/examens';

// ═══════════════════════════════════════════════════════════════════════════
// DONNÉES DES EXAMENS NATIONAUX — sessions, candidats, dossiers scolaires.
// Rien n'est chargé hors du module : ces hooks ne vivent que sur ses pages.
// Tables : docs/sql/examens_nationaux.sql (absentes des types générés).
// ═══════════════════════════════════════════════════════════════════════════

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;
export const BUCKET_EXAMENS = 'examens';

export interface SessionExamen {
  id: string;
  type: TypeExamen;
  anneeScolaire: string;
  nom: string;
  reglages: ReglagesSession;
  verrouillee: boolean;
  createdAt: string;
}

export interface DossierFige {
  annees: AnneeCursus[];
}

export interface Candidat {
  id: string;
  sessionId: string;
  studentProfileId: string;
  studentEnrollmentId?: string;
  numeroTable?: string;
  centre?: string;
  dossierFige?: DossierFige;
  figeLe?: string;
  figePar?: string;
  /** Pièces à fournir : ce que le candidat a remis (src/lib/examensPieces.ts). */
  pieces: PieceCandidat[];
  /** Résultat officiel, une fois saisi (src/lib/examensResultats.ts). */
  resultat?: ResultatCandidat;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mapSession = (r: any): SessionExamen => ({
  id: r.id, type: r.type, anneeScolaire: r.annee_scolaire, nom: r.nom,
  reglages: lireReglagesSession(r.reglages), verrouillee: !!r.verrouillee, createdAt: r.created_at,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mapCandidat = (r: any): Candidat => ({
  id: r.id, sessionId: r.session_id, studentProfileId: r.student_profile_id,
  studentEnrollmentId: r.student_enrollment_id ?? undefined,
  numeroTable: r.numero_table ?? undefined, centre: r.centre ?? undefined,
  dossierFige: r.dossier_fige && Array.isArray(r.dossier_fige.annees) ? r.dossier_fige as DossierFige : undefined,
  figeLe: r.fige_le ?? undefined, figePar: r.fige_par ?? undefined,
  // Colonne de l'étape 2 (examens_pieces.sql) : absente tant que le SQL n'est pas passé.
  pieces: lirePiecesCandidat(r.pieces),
  // Colonne de l'étape 4 (examens_resultats.sql).
  resultat: lireResultat(r.resultat),
});

const messageColonne = (e: unknown, colonne: string, fichier: string): string => {
  const m = (e as { message?: string } | null)?.message ?? '';
  return new RegExp(colonne).test(m) && /column|schema cache/.test(m)
    ? `Cette partie n'est pas encore installée sur la base de données (docs/sql/${fichier}).`
    : messageErreurExamens(e);
};

/**
 * Les résultats officiels des AUTRES sessions de l'école pour ce type
 * d'examen, avec la prévision faite à la saisie : de quoi ajuster les
 * prévisions (couche 4) et suivre l'évolution d'une année à l'autre.
 */
export const chargerResultatsPasses = async (schoolId: string, type: TypeExamen, sauf: string): Promise<{ session: SessionExamen; resultats: ResultatCandidat[] }[]> => {
  const { data: sessions, error } = await sb.from('exam_sessions').select('*').eq('school_id', schoolId).eq('type', type).neq('id', sauf);
  if (error) throw new Error(messageErreurExamens(error));
  if (!sessions?.length) return [];
  const { data, error: e2 } = await sb.from('exam_candidats').select('session_id, resultat')
    .in('session_id', sessions.map((x: { id: string }) => x.id)).not('resultat', 'is', null);
  // Colonne absente (SQL de l'étape 4 non passé) : rien à apprendre, sans bloquer l'écran.
  if (e2) return [];
  return sessions.map(mapSession)
    .map((session: SessionExamen) => ({
      session,
      resultats: (data ?? []).filter((r: { session_id: string }) => r.session_id === session.id).map((r: { resultat: unknown }) => lireResultat(r.resultat)).filter(Boolean) as ResultatCandidat[],
    }))
    .filter((x: { resultats: ResultatCandidat[] }) => x.resultats.length > 0)
    .sort((a: { session: SessionExamen }, b: { session: SessionExamen }) => a.session.anneeScolaire.localeCompare(b.session.anneeScolaire));
};

/** Le message à montrer quand les tables n'existent pas encore (SQL non appliqué). */
export const messageErreurExamens = (e: unknown): string => {
  const m = (e as { message?: string } | null)?.message ?? '';
  if (/exam_sessions|exam_candidats|cursus_annees/.test(m) && /does not exist|schema cache/.test(m)) {
    return "Le module n'est pas encore installé sur la base de données (docs/sql/examens_nationaux.sql).";
  }
  return m || 'Erreur inconnue';
};

/** Élèves proposés à une session : inscription de l'année → profil. */
export interface CandidatPropose { studentProfileId: string; studentEnrollmentId: string }

// ─── Liste des sessions ─────────────────────────────────────────────────────

export function useSessionsExamen() {
  const { school } = useAuth();
  const [sessions, setSessions] = useState<SessionExamen[]>([]);
  const [effectifs, setEffectifs] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);

  const charger = useCallback(async () => {
    if (!school?.id) return;
    setErreur(null);
    const [s, c] = await Promise.all([
      sb.from('exam_sessions').select('*').eq('school_id', school.id).order('annee_scolaire', { ascending: false }),
      sb.from('exam_candidats').select('session_id').eq('school_id', school.id),
    ]);
    if (s.error || c.error) { setErreur(messageErreurExamens(s.error ?? c.error)); setLoading(false); return; }
    setSessions((s.data ?? []).map(mapSession));
    const compte: Record<string, number> = {};
    for (const r of c.data ?? []) compte[r.session_id] = (compte[r.session_id] ?? 0) + 1;
    setEffectifs(compte);
    setLoading(false);
  }, [school?.id]);

  useEffect(() => { void charger(); }, [charger]);

  const creerSession = useCallback(async (o: {
    type: TypeExamen; anneeScolaire: string; nom: string; candidats: CandidatPropose[];
  }): Promise<SessionExamen> => {
    if (!school?.id) throw new Error('École introuvable');
    const { data, error } = await sb.from('exam_sessions').insert({
      school_id: school.id, type: o.type, annee_scolaire: o.anneeScolaire, nom: o.nom.trim(),
    }).select('*').single();
    if (error) throw new Error(/duplicate|unique/i.test(error.message)
      ? `Une session ${o.type === 'bac' ? 'du Bac' : 'du BFEM'} existe déjà pour cette année.` : messageErreurExamens(error));
    const session = mapSession(data);
    if (o.candidats.length) {
      const { error: e2 } = await sb.from('exam_candidats').insert(o.candidats.map(c => ({
        school_id: school.id, session_id: session.id,
        student_profile_id: c.studentProfileId, student_enrollment_id: c.studentEnrollmentId,
      })));
      if (e2) throw new Error(messageErreurExamens(e2));
    }
    await charger();
    return session;
  }, [school?.id, charger]);

  const renommerSession = useCallback(async (id: string, nom: string) => {
    const { error } = await sb.from('exam_sessions').update({ nom: nom.trim(), updated_at: new Date().toISOString() }).eq('id', id);
    if (error) throw new Error(messageErreurExamens(error));
    await charger();
  }, [charger]);

  const supprimerSession = useCallback(async (id: string) => {
    const { error } = await sb.from('exam_sessions').delete().eq('id', id);
    if (error) throw new Error(messageErreurExamens(error));
    await charger();
  }, [charger]);

  return { sessions, effectifs, loading, erreur, creerSession, renommerSession, supprimerSession, recharger: charger };
}

// ─── Une session : ses candidats et leurs dossiers ──────────────────────────

export function useSessionExamen(sessionId: string | undefined) {
  const { school, profile, user } = useAuth();
  const { classes, filieres } = useSchool();
  const { currentYear } = useSchoolYear();
  const [session, setSession] = useState<SessionExamen | null>(null);
  const [candidats, setCandidats] = useState<Candidat[]>([]);
  const [cursus, setCursus] = useState<Map<string, AnneeCursus[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [cursusLoading, setCursusLoading] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);

  const contexte = useCallback(() => ({
    schoolId: school?.id ?? '', classes, filieres, anneeEnCours: currentYear?.id ?? '',
  }), [school?.id, classes, filieres, currentYear?.id]);

  const chargerCandidats = useCallback(async (): Promise<Candidat[] | null> => {
    if (!school?.id || !sessionId) return null;
    const [s, c] = await Promise.all([
      sb.from('exam_sessions').select('*').eq('id', sessionId).maybeSingle(),
      sb.from('exam_candidats').select('*').eq('session_id', sessionId),
    ]);
    if (s.error || c.error) { setErreur(messageErreurExamens(s.error ?? c.error)); setLoading(false); return null; }
    setSession(s.data ? mapSession(s.data) : null);
    const liste = (c.data ?? []).map(mapCandidat);
    setCandidats(liste);
    setLoading(false);
    return liste;
  }, [school?.id, sessionId]);

  const chargerTout = useCallback(async () => {
    const liste = await chargerCandidats();
    if (!liste) { setCursusLoading(false); return; }
    setCursusLoading(true);
    try {
      setCursus(await chargerCursus(liste.map(c => c.studentProfileId), contexte()));
    } catch (e) {
      setErreur(`Les années passées n'ont pas pu être lues : ${messageErreurExamens(e)}`);
    } finally {
      setCursusLoading(false);
    }
  // Les classes arrivent après le premier rendu : on attend qu'elles soient là.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chargerCandidats, classes.length > 0, filieres.length]);

  useEffect(() => { void chargerTout(); }, [chargerTout]);

  /** Relit le cursus d'un seul élève (après une saisie). */
  const rechargerEleve = useCallback(async (studentProfileId: string) => {
    const r = await chargerCursus([studentProfileId], contexte());
    setCursus(prev => new Map(prev).set(studentProfileId, r.get(studentProfileId) ?? []));
  }, [contexte]);

  const ajouterCandidats = useCallback(async (liste: CandidatPropose[]) => {
    if (!school?.id || !sessionId || liste.length === 0) return;
    const { error } = await sb.from('exam_candidats').upsert(liste.map(c => ({
      school_id: school.id, session_id: sessionId,
      student_profile_id: c.studentProfileId, student_enrollment_id: c.studentEnrollmentId,
    })), { onConflict: 'session_id,student_profile_id', ignoreDuplicates: true });
    if (error) throw new Error(messageErreurExamens(error));
    await chargerTout();
  }, [school?.id, sessionId, chargerTout]);

  const retirerCandidat = useCallback(async (id: string) => {
    const { error } = await sb.from('exam_candidats').delete().eq('id', id);
    if (error) throw new Error(messageErreurExamens(error));
    setCandidats(prev => prev.filter(c => c.id !== id));
  }, []);

  const modifierReglages = useCallback(async (reglages: ReglagesSession) => {
    if (!sessionId) return;
    const { error } = await sb.from('exam_sessions').update({ reglages, updated_at: new Date().toISOString() }).eq('id', sessionId);
    if (error) throw new Error(messageErreurExamens(error));
    setSession(prev => prev ? { ...prev, reglages } : prev);
  }, [sessionId]);

  /** Enregistre une année saisie (ou corrigée) : une ligne par élève et par année scolaire. */
  const enregistrerAnnee = useCallback(async (studentProfileId: string, annee: AnneeCursus) => {
    if (!school?.id) return;
    const { error } = await sb.from('cursus_annees')
      .upsert(ligneDepuisAnnee(annee, school.id, studentProfileId), { onConflict: 'student_profile_id,annee_scolaire' });
    if (error) throw new Error(messageErreurExamens(error));
  }, [school?.id]);

  /** Plusieurs élèves d'un coup (saisie par classe). */
  const enregistrerAnnees = useCallback(async (lignes: { studentProfileId: string; annee: AnneeCursus }[]) => {
    if (!school?.id || lignes.length === 0) return;
    const { error } = await sb.from('cursus_annees')
      .upsert(lignes.map(l => ligneDepuisAnnee(l.annee, school.id, l.studentProfileId)), { onConflict: 'student_profile_id,annee_scolaire' });
    if (error) throw new Error(messageErreurExamens(error));
    const r = await chargerCursus([...new Set(lignes.map(l => l.studentProfileId))], contexte());
    setCursus(prev => { const m = new Map(prev); for (const [k, v] of r) m.set(k, v); return m; });
  }, [school?.id, contexte]);

  /** Supprime une année saisie : une année corrigée revient aux notes SenClass. */
  const supprimerAnnee = useCallback(async (id: string) => {
    const { error } = await sb.from('cursus_annees').delete().eq('id', id);
    if (error) throw new Error(messageErreurExamens(error));
  }, []);

  /** Dépose un document (photo, PDF) dans le dossier privé de l'école ; rend son chemin. */
  const deposerDocument = useCallback(async (studentProfileId: string, anneeScolaire: string, fichier: File): Promise<string> => {
    if (!school?.id) throw new Error('École introuvable');
    const ext = (fichier.name.split('.').pop() ?? 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '') || 'pdf';
    const chemin = `${school.id}/${studentProfileId}/${anneeScolaire}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from(BUCKET_EXAMENS).upload(chemin, fichier, { upsert: false, contentType: fichier.type || undefined });
    if (error) throw new Error(/mime|type/i.test(error.message) ? 'Format refusé : PDF, JPG, PNG ou WEBP seulement.' : /size|large/i.test(error.message) ? 'Fichier trop lourd (10 Mo au plus).' : error.message);
    return chemin;
  }, [school?.id]);

  /** Enregistre les pièces de plusieurs candidats (un clic, ou la saisie en masse). */
  const modifierPieces = useCallback(async (lignes: { candidatId: string; pieces: PieceCandidat[] }[]) => {
    if (lignes.length === 0) return;
    const maintenant = new Date().toISOString();
    // Affiché tout de suite ; relu depuis la base si elle refuse.
    const m = new Map(lignes.map(l => [l.candidatId, l.pieces]));
    setCandidats(prev => prev.map(c => (m.has(c.id) ? { ...c, pieces: m.get(c.id)! } : c)));
    for (let i = 0; i < lignes.length; i += 20) {
      const lot = lignes.slice(i, i + 20);
      const r = await Promise.all(lot.map(l =>
        sb.from('exam_candidats').update({ pieces: l.pieces, updated_at: maintenant }).eq('id', l.candidatId)));
      const e = r.find((x: { error: unknown }) => x.error)?.error;
      if (e) {
        await chargerCandidats();
        const message = (e as { message?: string }).message ?? '';
        throw new Error(/pieces/.test(message) && /column|schema cache/.test(message)
          ? "Les pièces ne sont pas encore installées sur la base de données (docs/sql/examens_pieces.sql)."
          : messageErreurExamens(e));
      }
    }
  }, [chargerCandidats]);

  /** Enregistre les résultats officiels de plusieurs candidats (saisie ou liste collée). */
  const modifierResultats = useCallback(async (lignes: { candidatId: string; resultat: ResultatCandidat | null }[]) => {
    if (lignes.length === 0) return;
    const maintenant = new Date().toISOString();
    const qui = nomDuCompte(profile, user) ?? undefined;
    const complets = lignes.map(l => ({ ...l, resultat: l.resultat ? { ...l.resultat, saisiLe: maintenant, saisiPar: qui } : null }));
    const m = new Map(complets.map(l => [l.candidatId, l.resultat ?? undefined]));
    setCandidats(prev => prev.map(c => (m.has(c.id) ? { ...c, resultat: m.get(c.id) } : c)));
    for (let i = 0; i < complets.length; i += 20) {
      const r = await Promise.all(complets.slice(i, i + 20).map(l =>
        sb.from('exam_candidats').update({ resultat: l.resultat, updated_at: maintenant }).eq('id', l.candidatId)));
      const e = r.find((x: { error: unknown }) => x.error)?.error;
      if (e) { await chargerCandidats(); throw new Error(messageColonne(e, 'resultat', 'examens_resultats.sql')); }
    }
  }, [chargerCandidats, profile, user]);

  /** Verrouille la session (résultats saisis) ou la rouvre. */
  const verrouiller = useCallback(async (verrouillee: boolean) => {
    if (!sessionId) return;
    const { error } = await sb.from('exam_sessions').update({ verrouillee, updated_at: new Date().toISOString() }).eq('id', sessionId);
    if (error) throw new Error(messageErreurExamens(error));
    setSession(prev => prev ? { ...prev, verrouillee } : prev);
  }, [sessionId]);

  /** Dépose le fichier d'une pièce (scan, photo) ; rend son chemin. */
  const deposerFichierPiece = useCallback(async (studentProfileId: string, pieceId: string, fichier: File): Promise<string> =>
    deposerDocument(studentProfileId, `pieces/${pieceId}`, fichier), [deposerDocument]);

  /** Fige le dossier (version déposée) ou le défige. */
  const figerDossier = useCallback(async (candidatId: string, dossier: DossierFige | null) => {
    const maj = dossier
      ? { dossier_fige: dossier, fige_le: new Date().toISOString(), fige_par: nomDuCompte(profile, user) ?? null, updated_at: new Date().toISOString() }
      : { dossier_fige: null, fige_le: null, fige_par: null, updated_at: new Date().toISOString() };
    const { error } = await sb.from('exam_candidats').update(maj).eq('id', candidatId);
    if (error) throw new Error(messageErreurExamens(error));
    setCandidats(prev => prev.map(c => c.id === candidatId
      ? { ...c, dossierFige: dossier ?? undefined, figeLe: dossier ? maj.fige_le ?? undefined : undefined, figePar: dossier ? maj.fige_par ?? undefined : undefined }
      : c));
  }, [profile, user]);

  return {
    session, candidats, cursus, loading, cursusLoading, erreur,
    rechargerEleve, ajouterCandidats, retirerCandidat, modifierReglages,
    enregistrerAnnee, enregistrerAnnees, supprimerAnnee, deposerDocument, figerDossier,
    modifierPieces, deposerFichierPiece, modifierResultats, verrouiller,
  };
}

/** Lien temporaire pour ouvrir un document déposé. */
export const lienDocument = async (chemin: string): Promise<string> => {
  const { data, error } = await supabase.storage.from(BUCKET_EXAMENS).createSignedUrl(chemin, 600);
  if (error || !data) throw new Error('Document introuvable');
  return data.signedUrl;
};
