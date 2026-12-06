-- Applied to Supabase project fnopntlihakgrydvwdge as migration "physics_tutor" (20261206050920).
-- Physics Tutor (owner-only for now). Slides from the owner's physics decks, AI picture descriptions,
-- full-text search, and owner corrections. Everything is locked to private.app_admins through RLS.
-- Rollout switch: private.feature_flags 'physics_tutor_all_registered' (false). When true, signed-in users may
-- READ slides/corrections and ask; only admins can ever write. The page has a matching JS flag.

create table if not exists private.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
revoke all on table private.feature_flags from public, anon, authenticated;
insert into private.feature_flags (key, enabled) values ('physics_tutor_all_registered', false)
on conflict (key) do nothing;

-- Boolean helpers for RLS (no data returned). SECURITY DEFINER so they can read private tables.
create or replace function public.tutor_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from private.app_admins a where a.user_id = auth.uid())
$$;
create or replace function public.tutor_can_read()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    exists (select 1 from private.app_admins a where a.user_id = auth.uid())
    or coalesce((select f.enabled from private.feature_flags f where f.key = 'physics_tutor_all_registered'), false)
  )
$$;
-- What the Worker checks (with the caller's own JWT) before spending Gemini calls.
create or replace function public.tutor_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('admin', public.tutor_is_admin(), 'can_use', public.tutor_can_read())
$$;
revoke all on function public.tutor_is_admin() from public, anon;
revoke all on function public.tutor_can_read() from public, anon;
revoke all on function public.tutor_access() from public, anon;
grant execute on function public.tutor_is_admin() to authenticated;
grant execute on function public.tutor_can_read() to authenticated;
grant execute on function public.tutor_access() to authenticated;

create table public.tutor_decks (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  source_type text not null default 'pdf' check (source_type in ('pdf', 'pptx')),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index tutor_decks_name_key on public.tutor_decks (lower(btrim(name)));

create table public.tutor_slides (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references public.tutor_decks(id) on delete cascade,
  slide_no int not null check (slide_no between 1 and 2000),
  image_path text check (image_path is null or char_length(image_path) <= 300),
  image_bytes int not null default 0 check (image_bytes between 0 and 5000000),
  image_w int, image_h int,
  text_content text not null default '' check (char_length(text_content) <= 20000),
  picture_desc text not null default '' check (char_length(picture_desc) <= 20000),
  desc_status text not null default 'pending' check (desc_status in ('pending', 'done', 'error', 'skipped')),
  desc_error text check (desc_error is null or char_length(desc_error) <= 500),
  desc_attempts int not null default 0,
  edited boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  fts tsvector generated always as (
    setweight(to_tsvector('english', coalesce(text_content, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(picture_desc, '')), 'B')
  ) stored,
  unique (deck_id, slide_no)
);
create index tutor_slides_fts_idx on public.tutor_slides using gin (fts);
create index tutor_slides_status_idx on public.tutor_slides (desc_status);

create table public.tutor_corrections (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(btrim(question)) between 1 and 1000),
  topic text not null default '' check (char_length(topic) <= 200),
  wrong_answer text not null default '' check (char_length(wrong_answer) <= 6000),
  correct_answer text not null check (char_length(btrim(correct_answer)) between 1 and 4000),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  fts tsvector generated always as (
    setweight(to_tsvector('english', coalesce(topic, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(question, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(correct_answer, '')), 'B')
  ) stored
);
create index tutor_corrections_fts_idx on public.tutor_corrections using gin (fts);

create or replace function private.tutor_touch()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger tutor_decks_touch before update on public.tutor_decks for each row execute function private.tutor_touch();
create trigger tutor_slides_touch before update on public.tutor_slides for each row execute function private.tutor_touch();
create trigger tutor_corrections_touch before update on public.tutor_corrections for each row execute function private.tutor_touch();

alter table public.tutor_decks enable row level security;
alter table public.tutor_slides enable row level security;
alter table public.tutor_corrections enable row level security;
revoke all on table public.tutor_decks, public.tutor_slides, public.tutor_corrections from anon;
grant select, insert, update, delete on table public.tutor_decks, public.tutor_slides, public.tutor_corrections to authenticated;

create policy "tutor_decks read" on public.tutor_decks for select to authenticated using ((select public.tutor_can_read()));
create policy "tutor_decks admin insert" on public.tutor_decks for insert to authenticated with check ((select public.tutor_is_admin()));
create policy "tutor_decks admin update" on public.tutor_decks for update to authenticated using ((select public.tutor_is_admin())) with check ((select public.tutor_is_admin()));
create policy "tutor_decks admin delete" on public.tutor_decks for delete to authenticated using ((select public.tutor_is_admin()));
create policy "tutor_slides read" on public.tutor_slides for select to authenticated using ((select public.tutor_can_read()));
create policy "tutor_slides admin insert" on public.tutor_slides for insert to authenticated with check ((select public.tutor_is_admin()));
create policy "tutor_slides admin update" on public.tutor_slides for update to authenticated using ((select public.tutor_is_admin())) with check ((select public.tutor_is_admin()));
create policy "tutor_slides admin delete" on public.tutor_slides for delete to authenticated using ((select public.tutor_is_admin()));
create policy "tutor_corrections read" on public.tutor_corrections for select to authenticated using ((select public.tutor_can_read()));
create policy "tutor_corrections admin insert" on public.tutor_corrections for insert to authenticated with check ((select public.tutor_is_admin()));
create policy "tutor_corrections admin update" on public.tutor_corrections for update to authenticated using ((select public.tutor_is_admin())) with check ((select public.tutor_is_admin()));
create policy "tutor_corrections admin delete" on public.tutor_corrections for delete to authenticated using ((select public.tutor_is_admin()));

-- Search (SECURITY INVOKER: RLS above decides what the caller sees). Any-word match, ranked.
create or replace function public.tutor_or_query(q text)
returns tsquery language sql immutable set search_path = '' as $$
  select case when count(*) = 0 then null
    else to_tsquery('simple', string_agg(quote_literal(lexeme) || ':*', ' | ')) end
  from unnest(to_tsvector('english', left(coalesce(q, ''), 1000))) as t(lexeme, positions, weights)
$$;
revoke all on function public.tutor_or_query(text) from public, anon;
grant execute on function public.tutor_or_query(text) to authenticated;

create or replace function public.tutor_search(q text, n int default 8)
returns table (id uuid, deck_id uuid, deck_name text, slide_no int, image_path text, text_content text, picture_desc text, rank real)
language sql stable security invoker set search_path = '' as $$
  with qq as (select public.tutor_or_query(q) as tq)
  select s.id, s.deck_id, d.name, s.slide_no, s.image_path, s.text_content, s.picture_desc,
         ts_rank_cd(s.fts, qq.tq, 32)::real as rank
  from public.tutor_slides s join public.tutor_decks d on d.id = s.deck_id, qq
  where qq.tq is not null and s.fts @@ qq.tq
  order by rank desc, d.name, s.slide_no
  limit least(greatest(coalesce(n, 8), 1), 20)
$$;
create or replace function public.tutor_match_corrections(q text, n int default 5)
returns table (id uuid, question text, topic text, correct_answer text, rank real)
language sql stable security invoker set search_path = '' as $$
  with qq as (select public.tutor_or_query(q) as tq)
  select c.id, c.question, c.topic, c.correct_answer, ts_rank_cd(c.fts, qq.tq, 32)::real
  from public.tutor_corrections c, qq
  where qq.tq is not null and c.fts @@ qq.tq
  order by 5 desc, c.updated_at desc
  limit least(greatest(coalesce(n, 5), 1), 10)
$$;
create or replace function public.tutor_storage_used()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('bytes', coalesce(sum(image_bytes), 0), 'slides', count(*), 'images', count(image_path),
    'pending', count(*) filter (where desc_status = 'pending'), 'errors', count(*) filter (where desc_status = 'error'))
  from public.tutor_slides
$$;
revoke all on function public.tutor_search(text, int) from public, anon;
revoke all on function public.tutor_match_corrections(text, int) from public, anon;
revoke all on function public.tutor_storage_used() from public, anon;
grant execute on function public.tutor_search(text, int) to authenticated;
grant execute on function public.tutor_match_corrections(text, int) to authenticated;
grant execute on function public.tutor_storage_used() to authenticated;

-- Private bucket for full slide images (WebP/JPEG, max 2 MB each). Read through signed URLs only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tutor-slides', 'tutor-slides', false, 2097152, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "tutor-slides read" on storage.objects for select to authenticated
  using (bucket_id = 'tutor-slides' and (select public.tutor_can_read()));
create policy "tutor-slides admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'tutor-slides' and (select public.tutor_is_admin()));
create policy "tutor-slides admin update" on storage.objects for update to authenticated
  using (bucket_id = 'tutor-slides' and (select public.tutor_is_admin()))
  with check (bucket_id = 'tutor-slides' and (select public.tutor_is_admin()));
create policy "tutor-slides admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'tutor-slides' and (select public.tutor_is_admin()));

-- Rollback: drop the three tutor_* tables, the tutor_* functions, the storage policies "tutor-slides *",
-- empty and delete the tutor-slides bucket, and delete private.feature_flags row physics_tutor_all_registered.
