DO $$
DECLARE before_digest text;
BEGIN
  LOCK TABLE public.plans IN ACCESS EXCLUSIVE MODE;
  SELECT md5(coalesce(jsonb_agg(to_jsonb(p) ORDER BY user_id)::text, '')) INTO before_digest FROM public.plans p;
-- Widen the existing JSONB contract without rewriting any saved plan or owner policy.
ALTER TABLE public.plans DROP CONSTRAINT plans_pay_period_valid;
ALTER TABLE public.plans ADD CONSTRAINT plans_pay_period_valid CHECK (
  pay_period IS NULL OR (
    jsonb_typeof(pay_period) = 'object'
    AND pay_period ?& ARRAY['frequency', 'nextPayday']
    AND pay_period->>'frequency' IN ('weekly', 'biweekly', 'semimonthly', 'monthly', 'bimonthly', 'irregular')
    AND jsonb_typeof(pay_period->'nextPayday') = 'string'
    AND pay_period->>'nextPayday' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  )
);
COMMENT ON COLUMN public.plans.pay_period IS 'Regular schedule anchor, or fixed inclusive planning end date for irregular income. Irregular periods require review instead of rolling forward. Existing owner RLS applies.';

  IF before_digest IS DISTINCT FROM (SELECT md5(coalesce(jsonb_agg(to_jsonb(p) ORDER BY user_id)::text, '')) FROM public.plans p) THEN
    RAISE EXCEPTION 'Irregular-period migration changed existing plan data';
  END IF;
END $$;
