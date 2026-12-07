-- Independent savings tracker. NULL keeps every existing plan byte-for-byte intact.
-- Existing savings_goal is a legacy derived reserve, not a savings target.
alter table public.plans add column if not exists savings_tracker jsonb
  check (savings_tracker is null or jsonb_typeof(savings_tracker) = 'object');
notify pgrst, 'reload schema';
