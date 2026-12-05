-- ═══════════════════════════════════════════════════════════════════════════
-- EXAMENS NATIONAUX — étape 4 : résultats officiels.
--
-- Le résultat de chaque candidat (admis au premier tour, au second tour,
-- ajourné, absent ; moyenne et mention si connues) et la prévision faite au
-- moment de la saisie, pour mesurer la fiabilité des prévisions et les
-- ajuster les années suivantes. Format : src/lib/examensResultats.ts.
--
-- Rien d'autre ne change : mêmes règles d'accès que le reste de exam_candidats
-- (école + permission « Examens »).
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.exam_candidats add column if not exists resultat jsonb;

notify pgrst, 'reload schema';
