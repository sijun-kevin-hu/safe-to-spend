-- Additive protection for the v2 money ledger. Existing plans are never rewritten.
create function public.preserve_money_movements() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare entry jsonb;
begin
  if old.savings_tracker->>'version' is distinct from '2' then return new; end if;
  if new.savings_tracker->>'version' is distinct from '2' then
    raise exception 'Update the app to preserve your savings plan.' using errcode = 'PT409';
  end if;
  -- Explicit corrections/deletions advance the existing activity revision.
  if new.activity_revision = old.activity_revision + 1 then return new; end if;
  if new.activity_revision <> old.activity_revision then
    raise exception 'Activity changed elsewhere. Reload your plan.' using errcode = 'PT409';
  end if;
  for entry in select value from jsonb_array_elements(old.savings_tracker->'contributions') loop
    if not exists (select 1 from jsonb_array_elements(new.savings_tracker->'contributions') n where n = entry) then
      raise exception 'Savings changed elsewhere. Reload your plan.' using errcode = 'PT409';
    end if;
  end loop;
  for entry in select value from jsonb_array_elements(old.savings_tracker->'incomeTargets') loop
    if not exists (select 1 from jsonb_array_elements(new.savings_tracker->'incomeTargets') n where n = entry) then
      raise exception 'Savings reminders changed elsewhere. Reload your plan.' using errcode = 'PT409';
    end if;
  end loop;
  for entry in select value from jsonb_array_elements(old.purchases) loop
    if entry->>'kind' = 'savings' or entry ? 'billId' or exists (
      select 1 from jsonb_array_elements(old.savings_tracker->'incomeTargets') t where t->>'incomeId' = entry->>'id'
    ) then
      if not exists (select 1 from jsonb_array_elements(new.purchases) n where n = entry) then
        raise exception 'Payments changed elsewhere. Reload your plan.' using errcode = 'PT409';
      end if;
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.preserve_money_movements() from public, anon, authenticated;
create trigger preserve_money_movements before update on public.plans
for each row execute function public.preserve_money_movements();
notify pgrst, 'reload schema';
