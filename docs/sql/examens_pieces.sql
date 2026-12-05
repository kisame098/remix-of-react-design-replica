-- ═══════════════════════════════════════════════════════════════════════════
-- EXAMENS NATIONAUX — étape 2 : pièces à fournir.
-- À exécuter UNE FOIS dans Supabase → SQL Editor, APRÈS examens_nationaux.sql.
--
-- La LISTE des pièces vit dans exam_sessions.reglages (jsonb, déjà là).
-- L'ÉTAT de chaque candidat vit sur sa ligne, comme les pièces des dossiers
-- des Financements (fin_dossiers.pieces) :
--   [{ pieceId, fournie, conforme, fichier, commentaire }]
-- Les fichiers vont dans le bucket privé « examens » (règles déjà en place).
--
-- Une seule colonne ajoutée, avec une valeur par défaut : aucune ligne
-- existante n'est modifiée, aucune règle d'accès ne change.
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.exam_candidats
  add column if not exists pieces jsonb not null default '[]'::jsonb;
