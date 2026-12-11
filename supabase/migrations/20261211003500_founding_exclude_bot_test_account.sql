-- Founding 50: don't count the bot test account (profiles id 16c91169-b378-4646-8de7-371d545f8e1a,
-- created 2026-12-06 for bot testing, display name "Test"). Cap stays 50, naming stays "Founding 50".
-- Functions only: no rows are updated or deleted. The bot account keeps its own founding tag and number (22);
-- every real member keeps their number (owner = #1). Today: 22 profiles, 21 counted -> 29 spots left.
-- Numbering still uses max(founding_number) over all rows, so the bot's number 22 is never handed out twice.

create or replace function private.profiles_founding_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare taken int; nxt int;
begin
  if tg_op = 'UPDATE' then
    new.founding_member := old.founding_member;
    new.founding_number := old.founding_number;
    return new;
  end if;
  -- INSERT: ignore anything the caller sent and assign in sign-up order (serialised by a lock).
  new.founding_member := false;
  new.founding_number := null;
  perform pg_advisory_xact_lock(hashtext('xraysavvy.founding_members'));
  select count(*) filter (where id <> '16c91169-b378-4646-8de7-371d545f8e1a'::uuid), coalesce(max(founding_number), 0)
    into taken, nxt from public.profiles where founding_member;
  if taken < 50 then
    new.founding_member := true;
    new.founding_number := nxt + 1;
  end if;
  return new;
end $$;
revoke all on function private.profiles_founding_guard() from public, anon, authenticated;

-- Public: just the number of Founding spots left (0..50), not counting the bot test account. No personal data.
create or replace function public.founding_spots_left()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0, 50 - count(*))::int from public.profiles
  where founding_member and id <> '16c91169-b378-4646-8de7-371d545f8e1a'::uuid
$$;
revoke all on function public.founding_spots_left() from public;
grant execute on function public.founding_spots_left() to anon, authenticated;

-- Rollback: re-run both functions from 20261206022612_founding_cap_50.sql (count every founding member).
