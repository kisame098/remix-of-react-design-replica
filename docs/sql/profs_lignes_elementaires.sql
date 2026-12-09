-- ═══════════════════════════════════════════════════════════════════════════
-- Professeurs du primaire (CI-CM2) : voir leurs classes et leurs élèves
-- ═══════════════════════════════════════════════════════════════════════════
-- En élémentaire, l'admin assigne le prof aux lignes du barème
-- (elementary_class_lines.teacher_id), pas aux matières (subjects).
-- get_my_teacher_class_ids ne connaissait pas ces lignes : le prof ne voyait
-- ni le nom de la classe ni ses élèves, donc rien à saisir.
-- On ajoute les classes de ses lignes élémentaires ; le reste est inchangé.
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function public.get_my_teacher_class_ids()
returns setof uuid
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select class_id from public.subjects where teacher_id = public.get_my_teacher_enrollment_id()
  union
  select class_id from public.schedule_events where teacher_id = public.get_my_teacher_enrollment_id()
  union
  select p.class_id from public.fp_promotions p
  join public.fp_affectations a on a.promotion_id = p.id
  where a.teacher_enrollment_id = public.get_my_teacher_enrollment_id()
  union
  select class_id from public.elementary_class_lines where teacher_id = public.get_my_teacher_enrollment_id();
$$;
