import { markBillPaid } from "./bills";
import { addSavingsContribution, recordTransaction, type ActivityEntry, type IncomeSavingsRule,
  type IncomeSavingsTarget, type SavingsContribution, type SavingsTracker, type TrackingState, type Transaction } from "./plan";
import type { Bill } from "../types/bill";

const money = (n: number) => Math.round(n * 100) / 100;
export function movementTracker(tracker: SavingsTracker): SavingsTracker {
  return { ...tracker, version: 2, incomeRule: tracker.incomeRule ?? null, incomeTargets: tracker.incomeTargets ?? [] };
}
export function incomeRuleError(rule: IncomeSavingsRule | null) {
  if (rule === null) return "";
  return !["percentage", "fixed"].includes(rule.kind) || !Number.isFinite(rule.value) || rule.value < (rule.kind === "fixed" ? 0.01 : Number.MIN_VALUE) ||
    rule.value > (rule.kind === "percentage" ? 100 : 1e12)
    ? rule.kind === "percentage" ? "Enter a percentage above 0 and up to 100." : "Enter an amount from $0.01 to $1,000,000,000,000." : "";
}
export function pendingSavings(tracker: SavingsTracker) {
  if (tracker.version !== 2) return [];
  return (tracker.incomeTargets ?? []).filter(t => !t.dismissed).map(target => ({ ...target,
    remaining: money(Math.max(0, target.amount - tracker.contributions.reduce((total, c) => total +
      (c.allocations ?? []).filter(a => a.targetId === target.id).reduce((sum, a) => sum + a.amount, 0), 0))),
  })).filter(t => t.remaining > 0);
}
export const savingsToSetAside = (tracker: SavingsTracker) => money(pendingSavings(tracker).reduce((s, t) => s + t.remaining, 0));
function targetAmount(rule: IncomeSavingsRule, income: number, limit = 1e12) {
  return money(Math.min(income, limit, rule.kind === "fixed" ? rule.value : income * rule.value / 100));
}

export function receiveTransaction(state: TrackingState, tracker: SavingsTracker, entry: Transaction) {
  const tracking = recordTransaction(state, entry);
  if (tracking === state || entry.kind !== "income" || !tracker.incomeRule) return { tracking, tracker };
  const next = movementTracker(tracker);
  const limit = tracker.goal && tracker.goal > 0 ? Math.max(0, money(tracker.goal - tracker.current - savingsToSetAside(tracker))) : undefined;
  const amount = targetAmount(next.incomeRule!, entry.amount, limit);
  if (amount > 0) next.incomeTargets = [...next.incomeTargets!, {
    id: `income-${entry.id}`, incomeId: entry.id, amount, createdAt: entry.createdAt,
    rule: { ...next.incomeRule! }, ...(limit !== undefined ? { limit } : {}),
  }];
  return { tracking, tracker: next };
}

export function payBill(state: TrackingState, tracker: SavingsTracker, bills: Bill[], billId: string,
  alreadyReflected: boolean, now: string, activityId: string, nextBillId: string) {
  const bill = bills.find(b => b.id === billId);
  if (!bill) return { tracking: state, tracker, bills };
  if (!alreadyReflected && !state.balanceUpdatedAt) throw new Error("Set your starting balance before recording a payment.");
  const next = markBillPaid(bills, billId, nextBillId);
  const tracking = alreadyReflected || bill.amount === 0 ? state : recordTransaction(state, {
    id: activityId, kind: "purchase", amount: bill.amount, createdAt: now, note: `Bill: ${bill.name}`.slice(0, 120),
  });
  if (tracking !== state) tracking.purchases = tracking.purchases.map(e => e.id === activityId ? { ...e, billId } : e);
  return { tracking, tracker: movementTracker(tracker), bills: next };
}

export function saveMoney(state: TrackingState, tracker: SavingsTracker, contribution: SavingsContribution,
  alreadyReflected: boolean, targetId?: string) {
  if (tracker.contributions.some(c => c.id === contribution.id)) return { tracking: state, tracker };
  if (!state.balanceUpdatedAt) throw new Error("Set your starting balance before recording savings.");
  const next = movementTracker(tracker);
  const targets = pendingSavings(next);
  if (targetId && !targets.some(t => t.id === targetId)) return { tracking: state, tracker };
  const remaining = targetId ? targets.find(t => t.id === targetId)!.remaining : contribution.amount;
  const amount = targetId ? remaining : money(contribution.amount);
  let available = amount;
  const allocations = [...targets].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).filter(t => !targetId || t.id === targetId)
    .flatMap(t => {
      const applied = money(Math.min(available, t.remaining)); available = money(available - applied);
      return applied > 0 ? [{ targetId: t.id, amount: applied }] : [];
    });
  const activityId = `saved-${contribution.id}`;
  const saved = { ...contribution, amount, activityId, alreadyReflected, allocations };
  const updated = addSavingsContribution(next, saved);
  const balance = alreadyReflected ? state.balance : money(state.balance - amount);
  if (!Number.isFinite(balance) || Math.abs(balance) > 1e12) throw new Error("The resulting balance is too large.");
  const activity: ActivityEntry = { id: activityId, kind: "savings", amount, createdAt: contribution.createdAt,
    savingsContributionId: contribution.id, balanceBefore: state.balance, balanceAfter: balance,
    ...(alreadyReflected ? { balanceApplied: false as const } : {}), note: "Moved to savings" };
  return { tracker: updated, tracking: { ...state, balance, purchases: [activity, ...state.purchases] } };
}

/** Savings movements remain real transfers even when their source income is corrected/deleted. */
export function reconcileSavings(tracker: SavingsTracker, before: ActivityEntry[], after: ActivityEntry[]): SavingsTracker {
  if (tracker.version !== 2) return tracker;
  const targets: IncomeSavingsTarget[] = (tracker.incomeTargets ?? []).flatMap(t => {
    const income = after.find(e => e.id === t.incomeId && e.kind === "income" && !e.historyOnly);
    if (!income) return [];
    const amount = targetAmount(t.rule, income.amount, t.limit);
    return amount > 0 ? [{ ...t, amount }] : [];
  });
  const ids = new Set(targets.map(t => t.id));
  let current = tracker.current;
  const contributions = tracker.contributions.flatMap(c => {
    if (!c.activityId) return [c];
    const entry = after.find(e => e.id === c.activityId && e.kind === "savings");
    const oldEntry = before.find(e => e.id === c.activityId);
    if (oldEntry) current = money(current + (entry?.amount ?? 0) - c.amount);
    if (!entry) return [];
    let available = entry.amount;
    const allocations = (c.allocations ?? []).filter(a => ids.has(a.targetId)).flatMap(a => {
      const amount = money(Math.min(available, a.amount)); available = money(available - amount);
      return amount > 0 ? [{ ...a, amount }] : [];
    });
    return [{ ...c, amount: entry.amount, allocations }];
  });
  // Correcting a transfer upward also covers savings that were pending then.
  // Preserve other receipts' allocations and never fund income received afterward.
  const revised = { ...tracker, contributions, incomeTargets: targets };
  for (const contribution of contributions) {
    const previous = tracker.contributions.find(c => c.id === contribution.id);
    if (!contribution.activityId || !previous || contribution.amount <= previous.amount) continue;
    let extra = money(contribution.amount - previous.amount);
    for (const target of pendingSavings(revised).filter(t => t.createdAt <= contribution.createdAt)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
      const amount = money(Math.min(extra, target.remaining));
      if (!amount) continue;
      const allocation = contribution.allocations!.find(a => a.targetId === target.id);
      if (allocation) allocation.amount = money(allocation.amount + amount);
      else contribution.allocations!.push({ targetId: target.id, amount });
      extra = money(extra - amount);
    }
  }
  if (current < 0 || current > 1e12) throw new Error("Correct your current savings total before changing this savings entry.");
  return { ...tracker, current, contributions, incomeTargets: targets };
}
