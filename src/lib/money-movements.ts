import { markBillPaid } from "./bills";
import {
  addSavingsContribution,
  recordTransaction,
  type ActivityEntry,
  type IncomeSavingsRule,
  type IncomeSavingsTarget,
  type SavingsContribution,
  type SavingsTracker,
  type TrackingState,
  type Transaction,
} from "./plan";
import type { Bill } from "../types/bill";

const money = (n: number) => Math.round(n * 100) / 100;
export function movementTracker(tracker: SavingsTracker): SavingsTracker {
  return {
    ...tracker,
    version: 2,
    incomeRule: tracker.incomeRule ?? null,
    incomeTargets: tracker.incomeTargets ?? [],
  };
}
export function incomeRuleError(rule: IncomeSavingsRule | null) {
  if (rule === null) return "";
  const minimum = rule.kind === "fixed" ? 0.01 : Number.MIN_VALUE;
  const maximum = rule.kind === "percentage" ? 100 : 1e12;
  const valid =
    ["percentage", "fixed"].includes(rule.kind) &&
    Number.isFinite(rule.value) &&
    rule.value >= minimum &&
    rule.value <= maximum;
  if (valid) return "";
  return rule.kind === "percentage"
    ? "Enter a percentage above 0 and up to 100."
    : "Enter an amount from $0.01 to $1,000,000,000,000.";
}

function allocatedToTarget(tracker: SavingsTracker, targetId: string) {
  return tracker.contributions.reduce((total, contribution) => {
    const allocated = (contribution.allocations ?? [])
      .filter((allocation) => allocation.targetId === targetId)
      .reduce((sum, allocation) => sum + allocation.amount, 0);
    return total + allocated;
  }, 0);
}

export function pendingSavings(tracker: SavingsTracker) {
  if (tracker.version !== 2) return [];
  return (tracker.incomeTargets ?? [])
    .filter((target) => !target.dismissed)
    .map((target) => ({
      ...target,
      remaining: money(Math.max(0, target.amount - allocatedToTarget(tracker, target.id))),
    }))
    .filter((target) => target.remaining > 0);
}

export function savingsToSetAside(tracker: SavingsTracker) {
  return money(pendingSavings(tracker).reduce((total, target) => total + target.remaining, 0));
}

function targetAmount(rule: IncomeSavingsRule, income: number, limit = 1e12) {
  return money(
    Math.min(income, limit, rule.kind === "fixed" ? rule.value : (income * rule.value) / 100),
  );
}

export function receiveTransaction(
  state: TrackingState,
  tracker: SavingsTracker,
  entry: Transaction,
) {
  const tracking = recordTransaction(state, entry);
  if (tracking === state || entry.kind !== "income" || !tracker.incomeRule)
    return { tracking, tracker };
  const next = movementTracker(tracker);
  const rule = tracker.incomeRule;
  const limit =
    tracker.goal && tracker.goal > 0
      ? Math.max(0, money(tracker.goal - tracker.current - savingsToSetAside(tracker)))
      : undefined;
  const amount = targetAmount(rule, entry.amount, limit);
  if (amount > 0) {
    next.incomeTargets = [
      ...(next.incomeTargets ?? []),
      {
        id: `income-${entry.id}`,
        incomeId: entry.id,
        amount,
        createdAt: entry.createdAt,
        rule: { ...rule },
        ...(limit !== undefined ? { limit } : {}),
      },
    ];
  }
  return { tracking, tracker: next };
}

export function payBill(
  state: TrackingState,
  tracker: SavingsTracker,
  bills: Bill[],
  billId: string,
  alreadyReflected: boolean,
  now: string,
  activityId: string,
  nextBillId: string,
) {
  const bill = bills.find((b) => b.id === billId);
  if (!bill) return { tracking: state, tracker, bills };
  if (!alreadyReflected && !state.balanceUpdatedAt)
    throw new Error("Set your starting balance before recording a payment.");
  const next = markBillPaid(bills, billId, nextBillId);
  const tracking =
    alreadyReflected || bill.amount === 0
      ? state
      : recordTransaction(state, {
          id: activityId,
          kind: "purchase",
          amount: bill.amount,
          createdAt: now,
          note: `Bill: ${bill.name}`.slice(0, 120),
          billId,
        });
  return { tracking, tracker: movementTracker(tracker), bills: next };
}

export function saveMoney(
  state: TrackingState,
  tracker: SavingsTracker,
  contribution: SavingsContribution,
  alreadyReflected: boolean,
  targetId?: string,
) {
  if (tracker.contributions.some((c) => c.id === contribution.id))
    return { tracking: state, tracker };
  if (!state.balanceUpdatedAt)
    throw new Error("Set your starting balance before recording savings.");
  const next = movementTracker(tracker);
  const targets = pendingSavings(next);
  const target = targetId ? targets.find((target) => target.id === targetId) : undefined;
  if (targetId && !target) return { tracking: state, tracker };
  const amount = targetId ? target!.remaining : money(contribution.amount);
  let available = amount;
  const allocations: NonNullable<SavingsContribution["allocations"]> = [];
  const orderedTargets = [...targets].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const pending of orderedTargets) {
    if (targetId && pending.id !== targetId) continue;
    const applied = money(Math.min(available, pending.remaining));
    available = money(available - applied);
    if (applied > 0) allocations.push({ targetId: pending.id, amount: applied });
  }
  const activityId = `saved-${contribution.id}`;
  const saved = {
    ...contribution,
    amount,
    activityId,
    alreadyReflected,
    allocations,
  };
  const updated = addSavingsContribution(next, saved);
  const balance = alreadyReflected ? state.balance : money(state.balance - amount);
  if (!Number.isFinite(balance) || Math.abs(balance) > 1e12)
    throw new Error("The resulting balance is too large.");
  const activity: ActivityEntry = {
    id: activityId,
    kind: "savings",
    amount,
    createdAt: contribution.createdAt,
    savingsContributionId: contribution.id,
    balanceBefore: state.balance,
    balanceAfter: balance,
    ...(alreadyReflected ? { balanceApplied: false as const } : {}),
    note: "Moved to savings",
  };
  return {
    tracker: updated,
    tracking: { ...state, balance, purchases: [activity, ...state.purchases] },
  };
}

/** Savings movements remain real transfers even when their source income is corrected/deleted. */
export function reconcileSavings(
  tracker: SavingsTracker,
  before: ActivityEntry[],
  after: ActivityEntry[],
): SavingsTracker {
  if (tracker.version !== 2) return tracker;
  const targets: IncomeSavingsTarget[] = [];
  for (const target of tracker.incomeTargets ?? []) {
    const income = after.find(
      (entry) => entry.id === target.incomeId && entry.kind === "income" && !entry.historyOnly,
    );
    if (!income) continue;
    const amount = targetAmount(target.rule, income.amount, target.limit);
    if (amount > 0) targets.push({ ...target, amount });
  }

  const targetIds = new Set(targets.map((target) => target.id));
  let current = tracker.current;
  const contributions: SavingsContribution[] = [];
  for (const contribution of tracker.contributions) {
    if (!contribution.activityId) {
      contributions.push(contribution);
      continue;
    }
    const entry = after.find(
      (entry) => entry.id === contribution.activityId && entry.kind === "savings",
    );
    const oldEntry = before.find((entry) => entry.id === contribution.activityId);
    if (oldEntry) current = money(current + (entry?.amount ?? 0) - contribution.amount);
    if (!entry) continue;

    let available = entry.amount;
    const allocations: NonNullable<SavingsContribution["allocations"]> = [];
    for (const allocation of contribution.allocations ?? []) {
      if (!targetIds.has(allocation.targetId)) continue;
      const amount = money(Math.min(available, allocation.amount));
      available = money(available - amount);
      if (amount > 0) allocations.push({ ...allocation, amount });
    }
    contributions.push({ ...contribution, amount: entry.amount, allocations });
  }
  // Correcting a transfer upward also covers savings that were pending then.
  // Preserve other receipts' allocations and never fund income received afterward.
  const revised = { ...tracker, contributions, incomeTargets: targets };
  for (const contribution of contributions) {
    const previous = tracker.contributions.find((c) => c.id === contribution.id);
    if (!contribution.activityId || !previous || contribution.amount <= previous.amount) continue;
    let extra = money(contribution.amount - previous.amount);
    for (const target of pendingSavings(revised)
      .filter((t) => t.createdAt <= contribution.createdAt)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
      const amount = money(Math.min(extra, target.remaining));
      if (!amount) continue;
      const allocation = contribution.allocations!.find((a) => a.targetId === target.id);
      if (allocation) allocation.amount = money(allocation.amount + amount);
      else contribution.allocations!.push({ targetId: target.id, amount });
      extra = money(extra - amount);
    }
  }
  if (current < 0 || current > 1e12)
    throw new Error("Correct your current savings total before changing this savings entry.");
  return { ...tracker, current, contributions, incomeTargets: targets };
}
