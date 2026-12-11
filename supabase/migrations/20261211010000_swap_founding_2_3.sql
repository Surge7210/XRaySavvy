-- Swap founding member numbers #2 and #3 (owner request, Dec 10, 2026):
--   Kayla Brito (e4f0150e-1704-4131-b17e-080f7c75d946): #3 -> #2
--   Vanessa     (7ea8f449-67bc-4b53-a4a7-477c8774ddcc): #2 -> #3
-- Why a trigger toggle: private.profiles_founding_guard() restores the old founding_number on every UPDATE
-- (so members can't renumber themselves), and founding_number is UNIQUE, so the swap goes through a
-- temporary number (1000002) while that one trigger is disabled. Everything runs in one transaction
-- (the migration runner wraps it), and the trigger is re-enabled before the end. No other rows change.
-- Applied to Supabase project fnopntlihakgrydvwdge as migration "swap_founding_2_3".

do $$
declare k uuid := 'e4f0150e-1704-4131-b17e-080f7c75d946'; v uuid := '7ea8f449-67bc-4b53-a4a7-477c8774ddcc'; n int;
begin
  select count(*) into n from public.profiles where id = k and display_name = 'Kayla Brito' and founding_number = 3;
  if n <> 1 then raise exception 'Expected Kayla Brito at #3'; end if;
  select count(*) into n from public.profiles where id = v and display_name = 'Vanessa' and founding_number = 2;
  if n <> 1 then raise exception 'Expected Vanessa at #2'; end if;

  alter table public.profiles disable trigger profiles_founding_guard;
  update public.profiles set founding_number = 1000002 where id = v and founding_number = 2;
  update public.profiles set founding_number = 2 where id = k and founding_number = 3;
  update public.profiles set founding_number = 3 where id = v and founding_number = 1000002;
  alter table public.profiles enable trigger profiles_founding_guard;

  select count(*) into n from public.profiles where id = k and founding_number = 2;
  if n <> 1 then raise exception 'Kayla Brito is not #2 after swap'; end if;
  select count(*) into n from public.profiles where id = v and founding_number = 3;
  if n <> 1 then raise exception 'Vanessa is not #3 after swap'; end if;
  if exists (select 1 from pg_trigger where tgrelid = 'public.profiles'::regclass and tgname = 'profiles_founding_guard' and tgenabled <> 'O') then
    raise exception 'founding guard trigger is not enabled';
  end if;
end $$;

-- Rollback (swap back): run the same block with the expected numbers reversed.
