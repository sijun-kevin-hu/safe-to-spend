import { initialSavingsTracker, type PlanInput, type StoredPlan } from "./plan";

/** Use the same fields and defaults for the loaded baseline and every save. */
export function createPlanInput(
  initialPlan: StoredPlan,
  changes: Partial<PlanInput> = {},
): PlanInput {
  const plan = { ...initialPlan, ...changes };
  return {
    ...(initialPlan.supportsMoneyMovements ? { moneyMovementVersion: 2 as const } : {}),
    activityRevision: plan.activityRevision ?? 0,
    balance: plan.balance,
    trackingPreference: plan.trackingPreference,
    payPeriod: plan.payPeriod ?? null,
    balanceUpdatedAt: plan.balanceUpdatedAt,
    purchases: plan.purchases,
    savingsAmount: plan.savingsAmount,
    savingsPercentage: plan.savingsPercentage,
    savingsIncomeAmount: plan.savingsIncomeAmount ?? null,
    savingsIncomePercentage: plan.savingsIncomePercentage ?? null,
    ...(initialPlan.supportsSavingsTracker ? { savingsTracker: initialSavingsTracker(plan) } : {}),
    incomeSavingsReserved: plan.incomeSavingsReserved ?? 0,
    billItems: plan.billItems,
  };
}
