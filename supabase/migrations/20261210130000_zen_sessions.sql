-- Applied to Supabase project fnopntlihakgrydvwdge as migration "zen_sessions" on 2026-12-10.
-- Study Zen time tracking (privacy-friendly, first-party). Modeled on page_views (20261112120000).
-- No names, emails, IPs, user ids, or raw user-agent strings are stored. visitor_id is the same random
-- browser id page_views uses. signed_in / is_owner are set server-side from the JWT, never from the client.
--
-- Writes only go through record_zen_session(): signed-in users only (Study Zen is a signed-in feature), and
-- a session's time can never grow faster than the wall clock, so nobody can inflate the numbers.
-- Reads only go through admin_zen_stats() (private.app_admins, like admin_visitor_stats()).
-- The table itself has RLS forced and no policies/grants, so direct reads and writes are blocked for everyone
-- except those two security-definer functions.

create table public.zen_sessions (
  session_id uuid primary key,                       -- random id made in the browser for one continuous stretch of one scene
  visitor_id uuid not null,
  scene text not null,                               -- scene id, e.g. 'cabin' (Winter Cabin) or 'rainy' (Castle)
  device text not null,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  duration_seconds int not null,                     -- active seconds with the scene on screen and the page visible
  signed_in boolean not null default true,
  is_owner boolean not null default false,
  constraint zen_sessions_scene_ok check (scene ~ '^[a-z0-9_-]{1,40}$'),
  constraint zen_sessions_device_ok check (device in ('mobile', 'tablet', 'desktop')),
  constraint zen_sessions_duration_ok check (duration_seconds between 10 and 21600)
);

comment on table public.zen_sessions is
  'Anonymous Study Zen usage. One row per continuous stretch on one scene. No names, emails, IPs, or account ids. Written only by record_zen_session; read only by admin_zen_stats.';
comment on column public.zen_sessions.visitor_id is 'Random anonymous id from the browser (localStorage). Not an account id.';
comment on column public.zen_sessions.duration_seconds is 'Active seconds (scene visible, page in the foreground). Capped server-side by elapsed wall-clock time and 6 hours.';
comment on column public.zen_sessions.signed_in is 'Set by the server from auth.uid().';
comment on column public.zen_sessions.is_owner is 'Set by the server when auth.uid() is in private.app_admins.';

create index zen_sessions_started_at_idx on public.zen_sessions (started_at);
create index zen_sessions_started_owner_idx on public.zen_sessions (started_at, is_owner);
create index zen_sessions_visitor_idx on public.zen_sessions (visitor_id, started_at);

alter table public.zen_sessions enable row level security;
alter table public.zen_sessions force row level security;
revoke all on table public.zen_sessions from public, anon, authenticated;
-- (no policies on purpose: only the security-definer functions below touch this table)

-- Insert-or-extend one session. Safe by construction:
--   * signed-in only; scene/device validated; visitor must match the stored row
--   * under 10 s is ignored
--   * a new row is credited at most 120 s (the browser reports at ~30 s, then every 30 s)
--   * later updates can only raise the total, and never above (seconds since the row's started_at) + 5, nor above 6 h
--   * at most 100 new sessions per visitor_id per 24 h
create or replace function public.record_zen_session(
  p_session_id uuid,
  p_visitor_id uuid,
  p_scene text,
  p_seconds int,
  p_device text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  is_own boolean;
  cur public.zen_sessions%rowtype;
  secs int;
  cap int;
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if p_session_id is null or p_visitor_id is null
     or p_scene is null or p_scene !~ '^[a-z0-9_-]{1,40}$'
     or p_device is null or p_device not in ('mobile', 'tablet', 'desktop') then
    raise exception 'invalid session' using errcode = '22023';
  end if;
  if p_seconds is null or p_seconds < 10 then
    return;
  end if;

  select * into cur from public.zen_sessions z where z.session_id = p_session_id;

  if not found then
    if (select count(*) from public.zen_sessions z
         where z.visitor_id = p_visitor_id and z.started_at > now() - interval '24 hours') >= 100 then
      return;
    end if;
    is_own := exists (select 1 from private.app_admins a where a.user_id = uid);
    secs := least(p_seconds, 120);
    insert into public.zen_sessions
      (session_id, visitor_id, scene, device, started_at, last_seen_at, duration_seconds, signed_in, is_owner)
    values
      (p_session_id, p_visitor_id, p_scene, p_device, now() - make_interval(secs => secs), now(), secs, true, is_own)
    on conflict (session_id) do nothing;
    return;
  end if;

  if cur.visitor_id <> p_visitor_id or cur.scene <> p_scene then
    return;
  end if;
  cap := least(21600, floor(extract(epoch from (now() - cur.started_at)))::int + 5);
  update public.zen_sessions z
     set duration_seconds = greatest(z.duration_seconds, least(p_seconds, cap)),
         last_seen_at = now()
   where z.session_id = p_session_id;
end;
$$;

revoke all on function public.record_zen_session(uuid, uuid, text, int, text) from public, anon;
grant execute on function public.record_zen_session(uuid, uuid, text, int, text) to authenticated;

-- Owner-only Study Zen stats. p_days: 7, 30 ... (1-365, days counted in America/Chicago); 0 or null = all time.
-- Owner sessions are excluded unless p_include_owner is true.
create or replace function public.admin_zen_stats(
  p_days int default 30,
  p_include_owner boolean default false
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  n int := case when coalesce(p_days, 0) <= 0 then null else least(p_days, 365) end;
  include_owner boolean := coalesce(p_include_owner, false);
  end_day date := (now() at time zone 'America/Chicago')::date;
  start_day date;
  result jsonb;
begin
  if uid is null or not exists (select 1 from private.app_admins a where a.user_id = uid) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if n is not null then start_day := end_day - (n - 1); end if;

  with
  filtered as (
    select z.*
    from public.zen_sessions z
    where (start_day is null or z.started_at >= (start_day::timestamp at time zone 'America/Chicago'))
      and z.started_at < ((end_day + 1)::timestamp at time zone 'America/Chicago')
      and (include_owner or z.is_owner is not true)
  ),
  scenes as (
    select
      f.scene,
      sum(f.duration_seconds)::int as seconds,
      count(*)::int as sessions,
      round(avg(f.duration_seconds))::int as avg_seconds,
      count(distinct f.visitor_id)::int as unique_visitors
    from filtered f
    group by f.scene
    order by sum(f.duration_seconds) desc, f.scene
  )
  select jsonb_build_object(
    'generated_at', now(),
    'timezone', 'America/Chicago',
    'days', n,
    'include_owner', include_owner,
    'range_start', start_day,
    'range_end', end_day,
    'totals', jsonb_build_object(
      'seconds', (select coalesce(sum(duration_seconds), 0)::int from filtered),
      'sessions', (select count(*)::int from filtered),
      'avg_seconds', (select coalesce(round(avg(duration_seconds)), 0)::int from filtered),
      'unique_visitors', (select count(distinct visitor_id)::int from filtered)
    ),
    'scenes', coalesce((select jsonb_agg(to_jsonb(s)) from scenes s), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

revoke all on function public.admin_zen_stats(int, boolean) from public, anon;
grant execute on function public.admin_zen_stats(int, boolean) to authenticated;
