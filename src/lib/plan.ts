import type { Bill } from "@/types/bill";

export type TrackingPreference = "purchases" | "balance";
export type TransactionKind = "purchase" | "income";
export type ActivityEntry = {
  id: string; amount: number; createdAt: string; note?: string;
  // Entries saved before income logging have no kind and remain purchases.
  kind?: TransactionKind | "balance_check_in" | "savings_transfer";
  balanceBefore?: number | null;
  balanceAfter?: number;
  savingsAllocated?: number;
  savingsSavedAt?: string;
  savingsSourceId?: string;
  historyOnly?: boolean;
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

export type SavingsContribution = { id: string; amount: number; createdAt: string };
export type SavingsTracker = { goal: number | null; current: number; contributions: SavingsContribution[] };

export type PlanInput = {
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
  return (tracker.goal === null || validMoney(tracker.goal)) && validMoney(tracker.current) &&
    Array.isArray(tracker.contributions) && tracker.contributions.every(entry => entry &&
      typeof entry.id === "string" && entry.id.length > 0 && entry.id.length <= 100 &&
      validMoney(entry.amount) && entry.amount >= 0.01 && typeof entry.createdAt === "string" &&
      Number.isFinite(Date.parse(entry.createdAt))) &&
    new Set(tracker.contributions.map(entry => entry.id)).size === tracker.contributions.length;
}
export function sameSavingsTracker(a: SavingsTracker, b: SavingsTracker) {
  return a.goal === b.goal && a.current === b.current && a.contributions.length === b.contributions.length &&
    a.contributions.every((entry, index) => {
      const other = b.contributions[index];
      return entry.id === other.id && entry.amount === other.amount && entry.createdAt === other.createdAt;
    });
}
