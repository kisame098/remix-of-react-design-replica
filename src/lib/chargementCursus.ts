import { supabase } from '@/integrations/supabase/client';
import { computeClassRanking, type StudentRanking } from '@/hooks/useClassRanking';
import type { Grade, SchoolClass, Student, Subject, SubjectSettingsData, Filiere } from '@/contexts/SchoolContext';
import { anneeDepuisClassements, anneeDepuisLigne, fusionnerAnnees, type AnneeCursus, type PeriodeClassee } from '@/lib/examens';

// ═══════════════════════════════════════════════════════════════════════════
// CHARGER LE CURSUS D'ÉLÈVES SUR TOUTES LEURS ANNÉES
//
// L'application ne charge que l'année en cours (SchoolContext). Le dossier
// d'examen a besoin des années PASSÉES de chaque candidat : on les lit ici, à
// part, élève par élève (student_profile_id → toutes ses inscriptions).
//
// Pour chaque inscription (une année, une classe), période par période :
//   1. le bulletin publié de la classe s'il existe — les chiffres remis aux
//      familles, figés (published_bulletins.data.classRankings) ;
//   2. sinon, recalcul avec la formule des bulletins (computeClassRanking,
//      toutes les notes de devoir) : l'année est alors « calculée ».
// Pour l'année EN COURS, une période non publiée n'est reprise que si sa date
// de fin est passée : un semestre en cours de saisie n'entre pas au dossier.
//
// Puis les années saisies par l'école (cursus_annees) remplacent celles-ci.
// ═══════════════════════════════════════════════════════════════════════════

// Tables absentes des types générés (docs/sql/examens_nationaux.sql).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

const PAR_LOT = 80;
const lots = <T,>(liste: T[], taille = PAR_LOT): T[][] => {
  const sortie: T[][] = [];
  for (let i = 0; i < liste.length; i += taille) sortie.push(liste.slice(i, i + taille));
  return sortie;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function parLots<T>(ids: string[], requete: (lot: string[]) => Promise<{ data: T[] | null; error: any }>): Promise<T[]> {
  const resultats = await Promise.all(lots([...new Set(ids)]).map(requete));
  const erreur = resultats.find(r => r.error)?.error;
  if (erreur) throw erreur;
  return resultats.flatMap(r => r.data ?? []);
}

interface Inscription { id: string; student_profile_id: string; class_id: string | null; academic_year_label: string }
interface Periode { id: string; name: string; type: string; ordering: number; academic_year_label: string; end_date: string | null }

export interface ContexteCursus {
  schoolId: string;
  classes: SchoolClass[];
  filieres: Filiere[];
  /** Année scolaire en cours (« 2026-2027 »). */
  anneeEnCours: string;
  /** Date du jour (ISO) — paramètre pour les tests. */
  aujourdHui?: string;
}

/** Classement d'une classe sur une période, recalculé depuis les notes (aucun bulletin publié). */
async function recalculer(classId: string, periode: Periode, eleves: Inscription[]): Promise<StudentRanking[]> {
  const { data: matieres, error } = await sb.from('subjects').select('*').eq('class_id', classId).eq('period_id', periode.id);
  if (error) throw error;
  if (!matieres?.length) return [];
  const ids = matieres.map((m: { id: string }) => m.id);
  const [notes, reglages, reglagesEleves] = await Promise.all([
    parLots(ids, lot => sb.from('grades').select('*').in('subject_id', lot)),
    parLots(ids, lot => sb.from('subject_settings').select('*').in('subject_id', lot)),
    parLots(ids, lot => sb.from('student_subject_settings').select('*').in('subject_id', lot)),
  ]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const subjects: Subject[] = matieres.map((r: any) => ({
    id: r.id, name: r.name, coefficient: Number(r.coefficient), classId: r.class_id, periodId: r.period_id,
    ordering: r.ordering ?? 0, subjectType: r.subject_type ?? 'obligatoire',
  }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const grades: Grade[] = (notes as any[]).map(r => ({
    id: r.id, studentEnrollmentId: r.student_enrollment_id, subjectId: r.subject_id,
    devoir1: r.devoir1 ?? undefined, devoir2: r.devoir2 ?? undefined, devoir3: r.devoir3 ?? undefined,
    devoir4: r.devoir4 ?? undefined, devoir5: r.devoir5 ?? undefined,
    composition: r.composition ?? undefined, note: r.note ?? undefined,
  }));
  const parMatiere = new Map<string, SubjectSettingsData>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const r of reglages as any[]) parMatiere.set(r.subject_id, {
    id: r.id, subjectId: r.subject_id, devoir1Active: r.devoir1_active, devoir2Active: r.devoir2_active,
    devoir3Active: r.devoir3_active, devoir4Active: r.devoir4_active, devoir5Active: r.devoir5_active, studentSettings: {},
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const r of reglagesEleves as any[]) {
    if (!parMatiere.has(r.subject_id)) parMatiere.set(r.subject_id, {
      id: '', subjectId: r.subject_id, devoir1Active: true, devoir2Active: true, devoir3Active: true,
      devoir4Active: false, devoir5Active: false, studentSettings: {},
    });
    parMatiere.get(r.subject_id)!.studentSettings[r.student_enrollment_id] = {
      active: r.active, customCoef: r.custom_coefficient != null ? String(r.custom_coefficient) : '',
    };
  }
  const students = eleves.map(e => ({ id: e.id, studentId: e.id, firstName: '', lastName: '', classId: classId }) as unknown as Student);
  return computeClassRanking(periode.id, classId, 'all', students, subjects, grades, id => parMatiere.get(id), periode.type === 'exam');
}

/**
 * Les années de cursus de chaque élève (clé : student_profile_id), années
 * SenClass et années saisies fusionnées, triées.
 */
export async function chargerCursus(profileIds: string[], ctx: ContexteCursus): Promise<Map<string, AnneeCursus[]>> {
  const resultat = new Map<string, AnneeCursus[]>(profileIds.map(id => [id, []]));
  if (profileIds.length === 0) return resultat;
  const aujourdHui = ctx.aujourdHui ?? new Date().toISOString().slice(0, 10);

  const [inscriptions, saisies] = await Promise.all([
    parLots<Inscription>(profileIds, lot => sb.from('student_enrollments')
      .select('id, student_profile_id, class_id, academic_year_label').in('student_profile_id', lot)),
    parLots(profileIds, lot => sb.from('cursus_annees').select('*').in('student_profile_id', lot)),
  ]);

  const avecClasse = inscriptions.filter(i => i.class_id);
  const annees = [...new Set(avecClasse.map(i => i.academic_year_label))];
  const classeIds = [...new Set(avecClasse.map(i => i.class_id!))];

  const [periodesRes, publies, affectations, camarades] = await Promise.all([
    sb.from('grade_periods').select('id, name, type, ordering, academic_year_label, end_date')
      .eq('school_id', ctx.schoolId).in('academic_year_label', annees),
    parLots<{ period_id: string; class_id: string; student_enrollment_id: string }>(avecClasse.map(i => i.id), lot =>
      sb.from('published_bulletins').select('period_id, class_id, student_enrollment_id').in('student_enrollment_id', lot)),
    parLots<{ class_id: string; academic_year_label: string; filiere_id: string }>(classeIds, lot =>
      sb.from('class_filiere_assignments').select('class_id, academic_year_label, filiere_id').in('class_id', lot)),
    // Les autres élèves des mêmes classes, pour recalculer un classement complet.
    parLots<Inscription>(classeIds, lot => sb.from('student_enrollments')
      .select('id, student_profile_id, class_id, academic_year_label').in('class_id', lot)),
  ]);
  if (periodesRes.error) throw periodesRes.error;
  const periodes: Periode[] = (periodesRes.data ?? []).filter((p: Periode) => p.type === 'semester');

  // Classement publié de chaque (période, classe) : un seul bulletin suffit,
  // il porte celui de toute la classe.
  const paires = [...new Map(publies.map(p => [`${p.period_id}|${p.class_id}`, p])).values()]
    .filter(p => periodes.some(x => x.id === p.period_id));
  const classementsPublies = new Map<string, StudentRanking[]>();
  await Promise.all(paires.map(async p => {
    const { data } = await sb.from('published_bulletins')
      .select('classement:data->classRankings').eq('period_id', p.period_id).eq('class_id', p.class_id).limit(1);
    const classement = data?.[0]?.classement;
    if (Array.isArray(classement)) classementsPublies.set(`${p.period_id}|${p.class_id}`, classement as StudentRanking[]);
  }));

  // Une fois par (classe, année) : le classement de chaque période.
  const cacheClasse = new Map<string, Promise<{ periodes: PeriodeClassee[]; calcule: boolean }>>();
  const classementsDe = (classId: string, annee: string) => {
    const cle = `${classId}|${annee}`;
    if (!cacheClasse.has(cle)) cacheClasse.set(cle, (async () => {
      const eleves = camarades.filter(c => c.class_id === classId && c.academic_year_label === annee);
      const sortie: PeriodeClassee[] = [];
      let calcule = false;
      for (const p of periodes.filter(x => x.academic_year_label === annee).sort((a, b) => a.ordering - b.ordering)) {
        const publie = classementsPublies.get(`${p.id}|${classId}`);
        if (publie) { sortie.push({ nom: p.name, classement: publie }); continue; }
        const enCours = annee === ctx.anneeEnCours && !(p.end_date && p.end_date < aujourdHui);
        if (enCours) continue;
        const classement = await recalculer(classId, p, eleves);
        if (classement.length) { sortie.push({ nom: p.name, classement }); calcule = true; }
      }
      return { periodes: sortie, calcule };
    })());
    return cacheClasse.get(cle)!;
  };

  await Promise.all(avecClasse.map(async i => {
    const classe = ctx.classes.find(c => c.id === i.class_id);
    if (!classe?.niveau) return;
    const { periodes: p, calcule } = await classementsDe(i.class_id!, i.academic_year_label);
    const affectation = affectations.find(a => a.class_id === i.class_id && a.academic_year_label === i.academic_year_label);
    const annee = anneeDepuisClassements({
      enrollmentId: i.id,
      anneeScolaire: i.academic_year_label,
      niveau: classe.niveau,
      classe: classe.name,
      serie: affectation ? ctx.filieres.find(f => f.id === affectation.filiere_id)?.name : undefined,
      source: calcule ? 'senclass_calcule' : 'senclass',
      periodes: p,
    });
    if (annee) resultat.get(i.student_profile_id)?.push(annee);
  }));

  // Les années saisies remplacent celles de SenClass de même année scolaire.
  for (const [profil, liste] of resultat) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const siennes = (saisies as any[]).filter(r => r.student_profile_id === profil).map(anneeDepuisLigne);
    resultat.set(profil, fusionnerAnnees(liste, siennes));
  }
  return resultat;
}
