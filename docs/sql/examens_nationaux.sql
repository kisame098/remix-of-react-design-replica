-- ═══════════════════════════════════════════════════════════════════════════
-- EXAMENS NATIONAUX (Bac, BFEM) — étape 1 : sessions, candidats, dossiers
-- scolaires. Mode classique. Cahier des charges :
-- docs/examens_nationaux_cahier_des_charges.md
--
-- À exécuter UNE FOIS dans Supabase → SQL Editor. Ne touche à AUCUNE table
-- existante : uniquement des tables nouvelles et un bucket nouveau.
--
--   • exam_sessions   : « Bac 2027 », « BFEM 2027 » — une par type et par année.
--   • exam_candidats  : les élèves présentés, et leur dossier FIGÉ au dépôt.
--   • cursus_annees   : une année du cycle d'un élève saisie par l'école (élève
--                       venu d'ailleurs, école nouvelle sur SenClass) ou
--                       corrigée à la main. Rattachée à l'ÉLÈVE, pas à la
--                       session : saisie une fois, elle sert pour toujours.
--                       Les années vécues dans SenClass ne sont PAS recopiées
--                       ici : elles se lisent dans les bulletins publiés.
--
-- Les documents déposés (livret papier photographié, bulletin d'une autre
-- école) vont dans le bucket privé « examens », rangés par école :
-- <school_id>/<student_profile_id>/<fichier>.
-- ═══════════════════════════════════════════════════════════════════════════

create table if not exists public.exam_sessions (
  id             uuid primary key default gen_random_uuid(),
  school_id      uuid not null references public.schools(id) on delete cascade,
  type           text not null check (type in ('bac', 'bfem')),
  -- Année scolaire de l'examen, même format que student_enrollments ("2026-2027").
  annee_scolaire text not null,
  nom            text not null,
  -- Réglages de la session (examens blancs, pièces, seuils…) : src/lib/examens.ts.
  reglages       jsonb not null default '{}'::jsonb,
  verrouillee    boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (school_id, type, annee_scolaire)
);
create index if not exists exam_sessions_ecole_idx on public.exam_sessions (school_id);

create table if not exists public.exam_candidats (
  id                    uuid primary key default gen_random_uuid(),
  school_id             uuid not null references public.schools(id) on delete cascade,
  session_id            uuid not null references public.exam_sessions(id) on delete cascade,
  student_profile_id    uuid not null references public.student_profiles(id) on delete cascade,
  -- Son inscription de l'année de l'examen (classe, série). Gardée nulle si
  -- l'inscription disparaît : le candidat reste dans la session.
  student_enrollment_id uuid references public.student_enrollments(id) on delete set null,
  numero_table          text,
  centre                text,
  note                  text,
  -- Dossier figé à l'impression pour dépôt : ce qui a été remis ne change plus,
  -- même si une note ou le nom d'une classe change ensuite.
  dossier_fige          jsonb,
  fige_le               timestamptz,
  fige_par              text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (session_id, student_profile_id)
);
create index if not exists exam_candidats_ecole_idx on public.exam_candidats (school_id);
create index if not exists exam_candidats_session_idx on public.exam_candidats (session_id);

create table if not exists public.cursus_annees (
  id                 uuid primary key default gen_random_uuid(),
  school_id          uuid not null references public.schools(id) on delete cascade,
  student_profile_id uuid not null references public.student_profiles(id) on delete cascade,
  annee_scolaire     text not null,
  niveau             text not null,
  -- Vrai quand l'école a corrigé à la main une année vécue dans SenClass :
  -- « Revenir aux notes SenClass » supprime simplement la ligne.
  repris_senclass    boolean not null default false,
  etablissement      text,
  classe             text,
  serie              text,
  effectif           integer check (effectif is null or effectif > 0),
  nb_periodes        integer not null default 2 check (nb_periodes between 1 and 3),
  -- [{ matiere, coefficient, notes: [{ note, rang }] (une par période), appreciation, professeur }]
  matieres           jsonb not null default '[]'::jsonb,
  -- [{ moyenne, rang }] : une par période.
  periodes           jsonb not null default '[]'::jsonb,
  moyenne_annuelle   numeric(5,2) check (moyenne_annuelle is null or moyenne_annuelle between 0 and 20),
  rang_annuel        integer check (rang_annuel is null or rang_annuel > 0),
  avis               text,
  decision           text,
  -- Chemin du document déposé dans le bucket « examens ».
  document           text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- Une année scolaire = une seule ligne (un redoublant a deux années de 1ère,
  -- donc deux lignes, sur deux années scolaires différentes).
  unique (student_profile_id, annee_scolaire)
);
create index if not exists cursus_annees_ecole_idx on public.cursus_annees (school_id);

-- ─── Règles d'accès : le personnel de l'école seulement ─────────────────────
-- get_my_school_id() est vide pour un élève connecté à son portail.
do $$
declare t text; op text;
begin
  foreach t in array array['exam_sessions', 'exam_candidats', 'cursus_annees']
  loop
    execute format('alter table public.%I enable row level security', t);
    foreach op in array array['select', 'insert', 'update', 'delete']
    loop
      execute format('drop policy if exists "%1$s: staff %2$s" on public.%1$I', t, op);
      if op = 'insert' then
        execute format('create policy "%1$s: staff insert" on public.%1$I for insert with check (school_id = get_my_school_id())', t);
      elsif op = 'update' then
        execute format('create policy "%1$s: staff update" on public.%1$I for update using (school_id = get_my_school_id()) with check (school_id = get_my_school_id())', t);
      else
        execute format('create policy "%1$s: staff %2$s" on public.%1$I for %2$s using (school_id = get_my_school_id())', t, op);
      end if;
    end loop;
  end loop;
end $$;

-- ─── Fichiers déposés : bucket privé, un dossier par école ──────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('examens', 'examens', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

do $$
declare op text;
begin
  foreach op in array array['select', 'insert', 'update', 'delete']
  loop
    execute format('drop policy if exists "examens: staff %1$s" on storage.objects', op);
    if op = 'insert' then
      execute 'create policy "examens: staff insert" on storage.objects for insert to authenticated
        with check (bucket_id = ''examens'' and (storage.foldername(name))[1] = get_my_school_id()::text)';
    elsif op = 'update' then
      execute 'create policy "examens: staff update" on storage.objects for update to authenticated
        using (bucket_id = ''examens'' and (storage.foldername(name))[1] = get_my_school_id()::text)
        with check (bucket_id = ''examens'' and (storage.foldername(name))[1] = get_my_school_id()::text)';
    else
      execute format('create policy "examens: staff %1$s" on storage.objects for %1$s to authenticated
        using (bucket_id = ''examens'' and (storage.foldername(name))[1] = get_my_school_id()::text)', op);
    end if;
  end loop;
end $$;
