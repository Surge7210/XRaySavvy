-- Applied to Supabase project fnopntlihakgrydvwdge as migration "founding_cap_50" (20261206022612).
-- Founding cap 100 -> 50. Functions only: no rows are updated, so every existing founding member stays tagged.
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
  select count(*), coalesce(max(founding_number), 0) into taken, nxt from public.profiles where founding_member;
  if taken < 50 then
    new.founding_member := true;
    new.founding_number := nxt + 1;
  end if;
  return new;
end $$;
revoke all on function private.profiles_founding_guard() from public, anon, authenticated;

-- Public: just the number of Founding spots left (0..50). Returns a bare integer, no personal data.
create or replace function public.founding_spots_left()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0, 50 - count(*))::int from public.profiles where founding_member
$$;
revoke all on function public.founding_spots_left() from public;
grant execute on function public.founding_spots_left() to anon, authenticated;

comment on column public.profiles.founding_member is 'Founding Member (first 50 accounts): free lifetime Pro when Pro launches. Set by trigger only.';

-- Rollback (back to the old cap of 100): re-run the two functions above with 50 replaced by 100.
