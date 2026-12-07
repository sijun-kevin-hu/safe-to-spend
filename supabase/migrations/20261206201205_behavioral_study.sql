-- Opt-in, seven-day study. No existing users are enrolled and no plans are changed.
create table public.study_enrollments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  study_version text not null default 'sprint5-tracking-v1' check (study_version = 'sprint5-tracking-v1'),
  consent_version text not null default '2026-12-06' check (consent_version = '2026-12-06'),
  assigned_mode text not null default (case when random() < 0.5 then 'purchases' else 'balance' end) check (assigned_mode in ('purchases','balance')),
  platform text not null check (platform in ('ios','android','web')),
  is_existing_user boolean not null,
  consented_at timestamptz not null default now(),
  ends_at timestamptz not null default (now() + interval '7 days'),
  withdrawn_at timestamptz,
  check (ends_at > consented_at)
);
alter table public.study_enrollments enable row level security;
revoke all on public.study_enrollments from anon, authenticated;
grant select on public.study_enrollments to authenticated;
grant insert (user_id,platform,is_existing_user) on public.study_enrollments to authenticated;
grant update (withdrawn_at) on public.study_enrollments to authenticated;
create policy study_enrollment_read on public.study_enrollments for select to authenticated
  using (user_id = (select auth.uid()));
create policy study_enrollment_join on public.study_enrollments for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy study_enrollment_withdraw on public.study_enrollments for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and withdrawn_at is not null);

create table public.study_events (
  enrollment_id uuid not null references public.study_enrollments(id) on delete cascade,
  id uuid not null,
  session_id uuid not null,
  name text not null check (name in ('session_started','screen_view','onboarding_started','onboarding_step','onboarding_completed','plan_saved','plan_save_failed','calculation_opened','validation_failed')),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  platform text not null check (platform in ('ios','android','web')),
  context text not null check (context in ('independent','guided')),
  tracking_mode text check (tracking_mode in ('purchases','balance')),
  actions text[] not null default '{}' check (actions <@ array['purchase','income','balance_check_in','savings_transfer','activity_edit','csv_import','bills','savings','period','tracking']::text[] and cardinality(actions) <= 10),
  screen text check (screen in ('home','plan','activity','plan_bills','plan_savings','plan_tracking','plan_period')),
  step text check (step in ('tracking','period','payday','setup','balance','bills','savings')),
  primary key (enrollment_id,id)
);
create index study_events_session_time on public.study_events (enrollment_id,occurred_at);
alter table public.study_events enable row level security;
revoke all on public.study_events from anon, authenticated;
grant select,delete on public.study_events to authenticated;
grant insert (enrollment_id,id,session_id,name,occurred_at,platform,context,tracking_mode,actions,screen,step) on public.study_events to authenticated;
create policy study_events_read on public.study_events for select to authenticated
  using (exists (select 1 from public.study_enrollments e where e.id=enrollment_id and e.user_id=(select auth.uid())));
create policy study_events_delete on public.study_events for delete to authenticated
  using (exists (select 1 from public.study_enrollments e where e.id=enrollment_id and e.user_id=(select auth.uid())));
create policy study_events_append on public.study_events for insert to authenticated
  with check (exists (select 1 from public.study_enrollments e
    where e.id=enrollment_id and e.user_id=(select auth.uid()) and e.withdrawn_at is null
      and study_events.occurred_at >= e.consented_at and study_events.occurred_at < e.ends_at
      and study_events.occurred_at <= now() + interval '5 minutes'
      and now() < e.ends_at + interval '48 hours'));

-- Invoker functions retain owner RLS. Column grants prevent choosing/changing groups.
create function public.join_tracking_study(p_platform text)
returns setof public.study_enrollments language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into public.study_enrollments (user_id,platform,is_existing_user)
    values (auth.uid(), p_platform, exists(select 1 from public.plans p where p.user_id=auth.uid() and p.balance_updated_at is not null))
    on conflict (user_id) do nothing;
  return query select * from public.study_enrollments where user_id=auth.uid();
end;
$$;
revoke all on function public.join_tracking_study(text) from public,anon;
grant execute on function public.join_tracking_study(text) to authenticated;

create function public.withdraw_tracking_study()
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  update public.study_enrollments set withdrawn_at=coalesce(withdrawn_at,now()) where user_id=auth.uid();
  delete from public.study_events where enrollment_id in (select id from public.study_enrollments where user_id=auth.uid());
end;
$$;
revoke all on function public.withdraw_tracking_study() from public,anon;
grant execute on function public.withdraw_tracking_study() to authenticated;
