import z = require("zod");
import { billSchema } from "./bill";

const idSchema = z.string().min(1).max(100);
const incomeRuleSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("percentage"), value: z.number().gt(0).max(100) }),
  z.object({ kind: z.literal("fixed"), value: z.number().min(0.01).max(1e12) }),
]);
export const savingsTrackerSchema = z.object({
  version: z.literal(2).optional(),
  incomeRule: incomeRuleSchema.nullable().optional(),
  incomeTargets: z.array(z.object({
    id: idSchema, incomeId: idSchema, amount: z.number().min(0.01).max(1e12), createdAt: z.iso.datetime(),
    rule: incomeRuleSchema, limit: z.number().min(0).max(1e12).optional(), dismissed: z.boolean().optional(),
  })).optional(),
  goal: z.number().min(0).max(1e12).nullable(),
  current: z.number().min(0).max(1e12),
  contributions: z.array(z.object({
    id: z.string().min(1).max(100),
    amount: z.number().min(0.01).max(1e12),
    createdAt: z.iso.datetime(),
    activityId: idSchema.optional(), alreadyReflected: z.boolean().optional(),
    allocations: z.array(z.object({ targetId: idSchema, amount: z.number().min(0.01).max(1e12) }))
      .refine(a => new Set(a.map(x => x.targetId)).size === a.length).optional(),
  })).refine(entries => new Set(entries.map(entry => entry.id)).size === entries.length,
    { message: "Savings contribution IDs must be unique." }),
}).refine(t => t.contributions.every(c => Math.round((c.allocations ?? []).reduce((s, a) => s + a.amount, 0) * 100) <= Math.round(c.amount * 100)))
  .refine(t => t.version === 2
    ? t.incomeRule !== undefined && t.incomeTargets !== undefined &&
      new Set(t.incomeTargets.map(x => x.id)).size === t.incomeTargets.length &&
      new Set(t.incomeTargets.map(x => x.incomeId)).size === t.incomeTargets.length
    : t.incomeRule === undefined && t.incomeTargets === undefined && t.contributions.every(c =>
      c.activityId === undefined && c.alreadyReflected === undefined && c.allocations === undefined),
  { message: "Invalid savings movement version or income targets." });

const planInputSchema = z.object({
  moneyMovementVersion: z.literal(2).optional(),
  savingsTracker: savingsTrackerSchema.optional(),
  payPeriod: z.object({
    frequency: z.enum(["weekly", "biweekly", "semimonthly", "monthly", "bimonthly", "irregular"]),
    nextPayday: z.iso.date().refine(date => date >= "1000-01-01"),
  }).nullable().default(null),
  activityRevision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  balance: z.number(),
  trackingPreference: z.enum(["purchases", "balance"]).nullable().default(null),
  balanceUpdatedAt: z.iso.datetime().nullable().default(null),
  purchases: z.array(z.object({
    id: z.string().min(1).max(100),
    amount: z.number(),
    createdAt: z.iso.datetime(),
    note: z.string().trim().max(120).optional(),
    kind: z.enum(["purchase", "income", "balance_check_in", "savings_transfer", "savings"]).optional(),
    billId: idSchema.optional(), savingsContributionId: idSchema.optional(), balanceApplied: z.literal(false).optional(),
    balanceBefore: z.number().nullable().optional(),
    balanceAfter: z.number().optional(),
    savingsSavedAt: z.iso.datetime().optional(),
    savingsSourceId: z.string().min(1).max(100).optional(),
    savingsAllocated: z.number().nonnegative().optional(),
    historyOnly: z.boolean().optional(),
  }).refine((item) => {
    if (item.billId !== undefined && (item.kind !== "purchase" || item.historyOnly)) return false;
    if ((item.kind === "savings") !== (item.savingsContributionId !== undefined)) return false;
    if (item.balanceApplied === false && item.kind !== "savings") return false;
    if (item.kind === "savings" && (item.balanceBefore == null || item.balanceAfter === undefined)) return false;
    if (item.historyOnly && (!(item.kind === "purchase" || item.kind === "income") || item.balanceBefore !== undefined || item.balanceAfter !== undefined || item.savingsAllocated !== undefined || item.savingsSavedAt !== undefined)) return false;
    if (item.savingsAllocated !== undefined && (item.kind !== "income" || item.savingsAllocated > item.amount)) return false;
    if (item.savingsSavedAt !== undefined && (item.kind !== "income" || !(item.savingsAllocated! > 0))) return false;
    if ((item.kind === "savings_transfer") !== (item.savingsSourceId !== undefined)) return false;
    if (item.kind === "savings_transfer" && (item.balanceBefore == null || item.balanceAfter === undefined)) return false;
    const checkIn = item.kind === "balance_check_in";
    if (!checkIn && item.amount < 0.01) return false;
    const hasBalances = item.balanceBefore !== undefined || item.balanceAfter !== undefined;
    if (!hasBalances) return !checkIn; // Legacy purchases/income have no snapshots.
    if (item.balanceBefore === undefined || item.balanceAfter === undefined) return false;
    if (item.balanceBefore === null) return checkIn && item.amount === 0;
    const change = Math.round((item.balanceAfter - item.balanceBefore) * 100) / 100;
    return change === (item.balanceApplied === false ? 0 : checkIn || item.kind === "income" ? item.amount : -item.amount);
  }, { message: "Activity balance details must match the recorded change." })).refine((items) => new Set(items.map((item) => item.id)).size === items.length,
    { message: "Transaction IDs must be unique." }).default([]),
  savingsAmount: z.number().nonnegative().nullable().default(null),
  savingsPercentage: z.number().min(0).max(100).nullable().default(null),
  savingsIncomeAmount: z.number().nonnegative().nullable().default(null),
  savingsIncomePercentage: z.number().min(0).max(100).nullable().default(null),
  incomeSavingsReserved: z.number().nonnegative().default(0),
  billItems: z.array(billSchema).refine((items) => new Set(items.map((bill) => bill.id)).size === items.length,
    { message: "Bill IDs must be unique." }),
});

export const planSchema = z.preprocess((value) => {
  if (
    value &&
    typeof value === "object" &&
    !("savingsAmount" in value) &&
    "savingsGoal" in value
  ) {
    return { ...value, savingsAmount: value.savingsGoal };
  }
  return value;
}, planInputSchema).refine(
  ({ savingsAmount, savingsPercentage, savingsIncomePercentage, savingsIncomeAmount }) =>
    [savingsAmount, savingsPercentage, savingsIncomePercentage, savingsIncomeAmount].filter(value => value !== null).length <= 1,
  { message: "Invalid legacy savings data." },
).refine((plan) => plan.purchases.every(e => {
  if (e.kind === "income" && e.savingsSavedAt) return plan.purchases.some(t => t.kind === "savings_transfer" && t.savingsSourceId === e.id && t.amount === e.savingsAllocated && t.createdAt === e.savingsSavedAt);
  if (e.kind === "savings_transfer" && e.savingsSourceId !== "carryover") return plan.purchases.some(i => i.kind === "income" && i.id === e.savingsSourceId && i.savingsSavedAt === e.createdAt && i.savingsAllocated === e.amount);
  return true;
}) && new Set(plan.purchases.filter(e => e.kind === "savings_transfer" && e.savingsSourceId !== "carryover").map(e => e.savingsSourceId)).size === plan.purchases.filter(e => e.kind === "savings_transfer" && e.savingsSourceId !== "carryover").length,
{ message: "Savings transfers must match completed income allocations." }).refine(plan => {
  const tracker = plan.savingsTracker;
  if (tracker?.version !== 2) return !plan.purchases.some(e => e.kind === "savings" || e.billId !== undefined);
  const targets = tracker.incomeTargets!;
  return targets.every(t => {
    const income = plan.purchases.find(e => e.id === t.incomeId && e.kind === "income" && !e.historyOnly);
    if (!income) return false;
    const expected = Math.round(Math.min(income.amount, t.limit ?? 1e12,
      t.rule.kind === "fixed" ? t.rule.value : income.amount * t.rule.value / 100) * 100) / 100;
    return t.amount === expected;
  }) && tracker.contributions.every(c => (!c.activityId || plan.purchases.some(e => e.id === c.activityId &&
    e.kind === "savings" && e.savingsContributionId === c.id && e.amount === c.amount && e.createdAt === c.createdAt &&
    (e.balanceApplied === false) === (c.alreadyReflected === true))) &&
    (c.allocations ?? []).every(a => targets.some(t => t.id === a.targetId))) &&
    plan.purchases.every(e => e.kind !== "savings" || tracker.contributions.some(c => c.activityId === e.id && c.id === e.savingsContributionId));
}, { message: "Savings movements and income targets must match their activity." }).transform(plan => {
  const tracker = plan.savingsTracker;
  const savingsReserved = tracker?.version === 2 ? (tracker.incomeTargets ?? []).filter(t => !t.dismissed).reduce((sum, t) => sum +
    Math.max(0, t.amount - tracker.contributions.reduce((n, c) => n + (c.allocations ?? []).filter(a => a.targetId === t.id).reduce((s, a) => s + a.amount, 0), 0)), 0) : 0;
  return { ...plan, savingsReserved: Math.round(savingsReserved * 100) / 100 };
});
