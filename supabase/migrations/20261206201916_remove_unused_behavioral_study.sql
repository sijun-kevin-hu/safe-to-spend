-- User requested methodology work only. Remove the unused study schema.
-- Guard against deleting any participant records; financial tables are untouched.
do $$ begin
  lock table public.study_enrollments, public.study_events in access exclusive mode;
  if exists(select 1 from public.study_enrollments) or exists(select 1 from public.study_events) then
    raise exception 'Study records exist; stop cleanup to preserve data.';
  end if;
  drop function public.join_tracking_study(text);
  drop function public.withdraw_tracking_study();
  drop table public.study_events;
  drop table public.study_enrollments;
end $$;
