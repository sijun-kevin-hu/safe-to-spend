import type { Bill } from "@/types/bill";

export type TrackingPreference = "purchases" | "balance";
export type TransactionKind = "purchase" | "income";
export type ActivityEntry = {
  id: string; amount: number; createdAt: string; note?: string;
  // Entries saved before income logging have no kind and remain purchases.
  kind?: TransactionKind | "balance_check_in" | "savings_transfer" | "savings";
  balanceBefore?: number | null;
  balanceAfter?: number;
  savingsAllocated?: number;
  savingsSavedAt?: string;
  savingsSourceId?: string;
  historyOnly?: boolean;
  billId?: string;
  savingsContributionId?: string;
  balanceApplied?: false;
};
export type Transaction = Omit<ActivityEntry, "kind"> & { kind?: TransactionKind };
export type TrackingState = {
  activityRevision?: number;
  balance: number;
  balanceUpdatedAt: string | null;
  // Keep the existing API/JSONB field name for compatibility.
  purchases: ActivityEntry[];
  incomeSavingsReserved?: number;
};

// The balance already includes logged transactions. A check-in replaces it outright.
export function updateTrackingBalance(state: TrackingState, balance: number, now: string,
  id = `balance-${now}-${balance}`): TrackingState {
  if (!Number.isFinite(balance)) throw new Error("Enter a valid balance.");
  if (state.purchases.some((item) => item.id === id)) return state;
  const balanceAfter = Math.round(balance * 100) / 100;
  const balanceBefore = state.balanceUpdatedAt === null ? null : state.balance;
  const entry: ActivityEntry = { id, kind: "balance_check_in", createdAt: now,
    amount: balanceBefore === null ? 0 : Math.round((balanceAfter - balanceBefore) * 100) / 100,
    balanceBefore, balanceAfter };
  return { ...state, balance: balanceAfter, balanceUpdatedAt: now, purchases: [entry, ...state.purchases] };
}

export function recordTransaction(state: TrackingState, transaction: Transaction): TrackingState {
  const kind = transaction.kind ?? "purchase";
  if (kind !== "purchase" && kind !== "income") throw new Error("Choose purchase or income.");
  if (!Number.isFinite(transaction.amount) || transaction.amount < 0.01 || transaction.amount > 1e12) {
    throw new Error(`Enter a valid ${kind} amount of at least $0.01.`);
  }
  if (state.purchases.some((item) => item.id === transaction.id)) return state;
  const amount = Math.round(transaction.amount * 100) / 100;
  const balance = Math.round((state.balance + (kind === "income" ? amount : -amount)) * 100) / 100;
  if (!Number.isFinite(balance)) throw new Error("Enter a smaller amount.");
  // New transactions never allocate savings. Historical metadata stays on existing entries.
  const { savingsAllocated: _allocated, savingsSavedAt: _saved, savingsSourceId: _source, ...entry } = transaction;
  return { ...state, balance, purchases: [{ ...entry, amount,
    balanceBefore: state.balance, balanceAfter: balance }, ...state.purchases] };
}

export function recordPurchase(state: TrackingState, purchase: Omit<Transaction, "kind">): TrackingState {
  return recordTransaction(state, purchase);
}

export type IncomeSavingsRule = { kind: "percentage" | "fixed"; value: number };
export type IncomeSavingsTarget = {
  id: string; incomeId: string; amount: number; createdAt: string;
  rule: IncomeSavingsRule; limit?: number; dismissed?: boolean;
};
export type SavingsContribution = {
  id: string; amount: number; createdAt: string; activityId?: string;
  alreadyReflected?: boolean; allocations?: { targetId: string; amount: number }[];
};
export type SavingsTracker = {
  goal: number | null; current: number; contributions: SavingsContribution[];
  version?: 2; incomeRule?: IncomeSavingsRule | null; incomeTargets?: IncomeSavingsTarget[];
};

export type PlanInput = {
  moneyMovementVersion?: 2;
  savingsTracker?: SavingsTracker;
  activityRevision?: number;
  payPeriod?: import("./pay-period").PayPeriod | null;
  balance: number;
  trackingPreference: TrackingPreference | null;
  balanceUpdatedAt: string | null;
  purchases: ActivityEntry[];
  savingsAmount: number | null;
  savingsPercentage: number | null;
  savingsIncomePercentage?: number | null;
  savingsIncomeAmount?: number | null;
  incomeSavingsReserved?: number;
  billItems: Bill[];
};

export type StoredPlan = PlanInput & {
  supportsMoneyMovements?: boolean;
  supportsSavingsTracker?: boolean;
  supportsActivityEditing?: boolean;
  supportsCsvImport?: boolean;
  supportsPayPeriod?: boolean;
  supportsIrregularPeriods?: boolean;
  savingsReserved: number;
  supportsIncome: boolean;
  supportsRecurringBills: boolean;
  supportsIncomeSavings: boolean;
  supportsSavingsTasks?: boolean;
};

// Pending reserves were never saved money. Only completed transfers seed the tracker.
// Legacy settings and activity remain stored independently and are never reapplied.
export function initialSavingsTracker(plan: Pick<PlanInput, "savingsTracker" | "purchases">): SavingsTracker {
  return plan.savingsTracker ?? {
    goal: null,
    current: Math.round(plan.purchases.filter(entry => entry.kind === "savings_transfer")
      .reduce((total, entry) => total + entry.amount, 0) * 100) / 100,
    contributions: [],
  };
}

export function savingsAmountError(value: string, optional = false) {
  if (optional && !value.trim()) return "";
  const amount = Number(value);
  return !value.trim() || !Number.isFinite(amount) || amount < 0 || amount > 1e12
    ? "Enter an amount from $0 to $1,000,000,000,000." : "";
}

export function addSavingsContribution(tracker: SavingsTracker, contribution: SavingsContribution): SavingsTracker {
  if (tracker.contributions.some(entry => entry.id === contribution.id)) return tracker;
  if (!Number.isFinite(contribution.amount) || contribution.amount < 0.01 || contribution.amount > 1e12) {
    throw new Error("Enter a savings contribution of at least $0.01.");
  }
  const amount = Math.round(contribution.amount * 100) / 100;
  const current = Math.round((tracker.current + amount) * 100) / 100;
  if (!Number.isFinite(current) || current > 1e12) throw new Error("Your current savings amount is too large.");
  return { ...tracker, current, contributions: [{ ...contribution, amount }, ...tracker.contributions] };
}

export function savingsProgress(tracker: SavingsTracker) {
  return tracker.goal && tracker.goal > 0 ? Math.min(1, tracker.current / tracker.goal) : 0;
}

export function isSavingsTracker(value: unknown): value is SavingsTracker {
  if (!value || typeof value !== "object") return false;
  const tracker = value as SavingsTracker;
  const validMoney = (amount: number) => Number.isFinite(amount) && amount >= 0 && amount <= 1e12;
  const validId = (id: unknown) => typeof id === "string" && id.length > 0 && id.length <= 100;
  const rule = (r: IncomeSavingsRule) => r && ["percentage", "fixed"].includes(r.kind) &&
    Number.isFinite(r.value) && r.value > 0 && r.value <= (r.kind === "percentage" ? 100 : 1e12);
  if (tracker.version !== undefined && tracker.version !== 2) return false;
  if (tracker.version === 2 && (
    !(tracker.incomeRule === null || rule(tracker.incomeRule!)) || !Array.isArray(tracker.incomeTargets) ||
    !tracker.incomeTargets.every(t => t && validId(t.id) && validId(t.incomeId) && rule(t.rule) &&
      validMoney(t.amount) && t.amount >= 0.01 && Number.isFinite(Date.parse(t.createdAt)) &&
      (t.limit === undefined || validMoney(t.limit)) && (t.dismissed === undefined || typeof t.dismissed === "boolean")) ||
    new Set(tracker.incomeTargets.map(t => t.id)).size !== tracker.incomeTargets.length ||
    new Set(tracker.incomeTargets.map(t => t.incomeId)).size !== tracker.incomeTargets.length
  )) return false;
  return (tracker.goal === null || validMoney(tracker.goal)) && validMoney(tracker.current) &&
    Array.isArray(tracker.contributions) && tracker.contributions.every(entry => entry &&
      typeof entry.id === "string" && entry.id.length > 0 && entry.id.length <= 100 &&
      validMoney(entry.amount) && entry.amount >= 0.01 && typeof entry.createdAt === "string" &&
      Number.isFinite(Date.parse(entry.createdAt)) &&
      (entry.activityId === undefined || validId(entry.activityId)) &&
      (entry.alreadyReflected === undefined || typeof entry.alreadyReflected === "boolean") &&
      (entry.allocations === undefined || (Array.isArray(entry.allocations) && entry.allocations.every(a =>
        validId(a.targetId) && validMoney(a.amount) && a.amount >= 0.01) &&
        new Set(entry.allocations.map(a => a.targetId)).size === entry.allocations.length &&
        Math.round(entry.allocations.reduce((s, a) => s + a.amount, 0) * 100) <= Math.round(entry.amount * 100)))) &&
    new Set(tracker.contributions.map(entry => entry.id)).size === tracker.contributions.length;
}
export function sameSavingsTracker(a: SavingsTracker, b: SavingsTracker) {
  const key = (v: unknown) => JSON.stringify(v, (_k, x) => x && typeof x === "object" && !Array.isArray(x)
    ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x);
  return key(a) === key(b);
}
