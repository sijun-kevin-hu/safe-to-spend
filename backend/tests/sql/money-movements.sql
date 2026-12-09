-- Run after the additive migration in a disposable database or a transaction.
begin;
create temporary table money_guard_test (activity_revision bigint not null default 0, purchases jsonb not null, savings_tracker jsonb);
create trigger money_guard before update on money_guard_test for each row execute function public.preserve_money_movements();
insert into money_guard_test values (0,'[{"id":"income","kind":"income","amount":100}]','{"version":2,"goal":500,"current":50,"contributions":[],"incomeRule":null,"incomeTargets":[{"id":"target","incomeId":"income","amount":10}]}');
do $$ begin
  begin update money_guard_test set savings_tracker=null; raise exception 'Expected downgrade rejection'; exception when sqlstate 'PT409' then null; end;
  begin update money_guard_test set savings_tracker=savings_tracker || '{"incomeTargets":[]}'; raise exception 'Expected target protection'; exception when sqlstate 'PT409' then null; end;
  begin update money_guard_test set purchases='[]'; raise exception 'Expected income protection'; exception when sqlstate 'PT409' then null; end;
end $$;
-- New receipts can be added and identically retried; stale removal is rejected.
update money_guard_test set savings_tracker=savings_tracker || '{"current":60,"contributions":[{"id":"saved","amount":10}]}', purchases=purchases || '[{"id":"saved","kind":"savings","amount":10}]';
update money_guard_test set savings_tracker=savings_tracker, purchases=purchases;
do $$ begin
  begin update money_guard_test set savings_tracker=savings_tracker || '{"contributions":[]}'; raise exception 'Expected savings protection'; exception when sqlstate 'PT409' then null; end;
  begin update money_guard_test set purchases='[{"id":"income","kind":"income","amount":100}]'; raise exception 'Expected transfer protection'; exception when sqlstate 'PT409' then null; end;
end $$;
-- Explicit corrections and skips advance revision; even these cannot downgrade v2.
update money_guard_test set activity_revision=1,savings_tracker=savings_tracker || '{"incomeTargets":[],"contributions":[],"current":50}', purchases='[]';
do $$ begin
  begin update money_guard_test set activity_revision=2,savings_tracker='{"goal":500,"current":50,"contributions":[]}'; raise exception 'Expected downgrade rejection after correction'; exception when sqlstate 'PT409' then null; end;
end $$;
rollback;
