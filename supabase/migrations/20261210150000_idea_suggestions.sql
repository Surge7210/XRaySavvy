-- Applied to Supabase project fnopntlihakgrydvwdge as migration "idea_suggestions" on 2026-12-10.
-- Idea suggestions ("💡 Suggest an idea"): signed-in users send feature / new-scene / other ideas to the owner.
-- Same security pattern as page_views / zen_sessions: RLS forced, no direct table grants. Users write only through
-- submit_idea() (own user id from the JWT, validated, rate limited). Only the owner (private.app_admins) can list
-- ideas (admin_list_ideas, with the submitter's email from auth.users) or change their status (admin_set_idea_status).

create table public.idea_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null,
  idea_text text not null,
  context text,                                  -- where the form was opened from, e.g. 'account', 'zen-scene', 'progress'
  status text not null default 'new',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint idea_suggestions_type_ok check (type in ('feature', 'scene', 'other')),
  constraint idea_suggestions_status_ok check (status in ('new', 'planned', 'done')),
  constraint idea_suggestions_text_len check (char_length(idea_text) between 10 and 800),
  constraint idea_suggestions_context_ok check (context is null or context ~ '^[a-z0-9_-]{1,40}$')
);

comment on table public.idea_suggestions is
  'Ideas sent by signed-in users. Written only by submit_idea(); read/updated only by the owner via admin_list_ideas / admin_set_idea_status.';

create index idea_suggestions_created_idx on public.idea_suggestions (created_at desc);
create index idea_suggestions_user_created_idx on public.idea_suggestions (user_id, created_at desc);
create index idea_suggestions_status_idx on public.idea_suggestions (status, created_at desc);

alter table public.idea_suggestions enable row level security;
alter table public.idea_suggestions force row level security;
revoke all on table public.idea_suggestions from public, anon, authenticated;
-- (no policies on purpose: only the security-definer functions below touch this table)

-- Send an idea. Signed-in only. Own user id comes from the JWT, never from the client.
-- type: feature | scene | other. Text is trimmed, 10-800 characters. At most 10 ideas per user per 24 hours.
-- Sending the exact same text again within 24 hours is accepted but not stored twice.
create or replace function public.submit_idea(
  p_type text,
  p_text text,
  p_context text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  t text := btrim(coalesce(p_text, ''));
  ctx text := nullif(btrim(coalesce(p_context, '')), '');
  new_id uuid;
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if p_type is null or p_type not in ('feature', 'scene', 'other') then
    raise exception 'invalid type' using errcode = '22023';
  end if;
  if char_length(t) < 10 then
    raise exception 'idea too short' using errcode = '22023';
  end if;
  if char_length(t) > 800 then
    raise exception 'idea too long' using errcode = '22023';
  end if;
  if ctx is not null and ctx !~ '^[a-z0-9_-]{1,40}$' then
    ctx := null;
  end if;

  select i.id into new_id from public.idea_suggestions i
   where i.user_id = uid and i.idea_text = t and i.created_at > now() - interval '24 hours'
   limit 1;
  if new_id is not null then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  if (select count(*) from public.idea_suggestions i
       where i.user_id = uid and i.created_at > now() - interval '24 hours') >= 10 then
    raise exception 'too many ideas today' using errcode = '54000';
  end if;

  insert into public.idea_suggestions (user_id, type, idea_text, context)
  values (uid, p_type, t, ctx);
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.submit_idea(text, text, text) from public, anon;
grant execute on function public.submit_idea(text, text, text) to authenticated;

-- Owner-only list, newest first, with the submitter's full email (same as admin_recent_signups).
-- p_type / p_status: null or 'all' = no filter. Counts are overall (not filtered) so the "new" badge is always right.
create or replace function public.admin_list_ideas(
  p_type text default null,
  p_status text default null,
  p_limit int default 100
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  n int := least(greatest(coalesce(p_limit, 100), 1), 500);
  ty text := case when p_type is null or p_type = 'all' then null else p_type end;
  st text := case when p_status is null or p_status = 'all' then null else p_status end;
  result jsonb;
begin
  if uid is null or not exists (select 1 from private.app_admins a where a.user_id = uid) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if ty is not null and ty not in ('feature', 'scene', 'other') then
    raise exception 'invalid type' using errcode = '22023';
  end if;
  if st is not null and st not in ('new', 'planned', 'done') then
    raise exception 'invalid status' using errcode = '22023';
  end if;

  select jsonb_build_object(
    'generated_at', now(),
    'counts', jsonb_build_object(
      'total', (select count(*) from public.idea_suggestions),
      'new', (select count(*) from public.idea_suggestions where status = 'new'),
      'planned', (select count(*) from public.idea_suggestions where status = 'planned'),
      'done', (select count(*) from public.idea_suggestions where status = 'done')
    ),
    'ideas', coalesce((
      select jsonb_agg(r order by r.created_at desc)
      from (
        select i.id, u.email as email, i.type, i.idea_text as text, i.context, i.status, i.created_at
        from public.idea_suggestions i
        left join auth.users u on u.id = i.user_id
        where (ty is null or i.type = ty) and (st is null or i.status = st)
        order by i.created_at desc
        limit n
      ) r
    ), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

revoke all on function public.admin_list_ideas(text, text, int) from public, anon;
grant execute on function public.admin_list_ideas(text, text, int) to authenticated;

-- Owner-only status change: new / planned / done.
create or replace function public.admin_set_idea_status(
  p_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or not exists (select 1 from private.app_admins a where a.user_id = uid) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('new', 'planned', 'done') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  update public.idea_suggestions set status = p_status, updated_at = now() where id = p_id;
end;
$$;

revoke all on function public.admin_set_idea_status(uuid, text) from public, anon;
grant execute on function public.admin_set_idea_status(uuid, text) to authenticated;
