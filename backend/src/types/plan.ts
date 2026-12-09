import type { Bill } from "./bill";

export interface Plan {
  moneyMovementVersion?: 2 | undefined;
  savingsTracker?: import("zod").infer<typeof import("../schemas/plan").savingsTrackerSchema> | undefined;
  payPeriod: { frequency: "weekly" | "biweekly" | "semimonthly" | "monthly" | "bimonthly" | "irregular"; nextPayday: string } | null;
  activityRevision?: number | undefined;
  balance: number;
  trackingPreference: "purchases" | "balance" | null;
  balanceUpdatedAt: string | null;
  // Legacy purchases without a kind are treated as purchases.
  purchases: { id: string; amount: number; createdAt: string; note?: string | undefined;
    kind?: "purchase" | "income" | "balance_check_in" | "savings_transfer" | "savings" | undefined;
    billId?: string | undefined; savingsContributionId?: string | undefined; balanceApplied?: false | undefined;
    balanceBefore?: number | null | undefined; balanceAfter?: number | undefined;
    savingsSavedAt?: string | undefined; savingsSourceId?: string | undefined;
    historyOnly?: boolean | undefined;
    savingsAllocated?: number | undefined }[];
  savingsAmount: number | null;
  savingsPercentage: number | null;
  savingsIncomeAmount: number | null;
  savingsIncomePercentage: number | null;
  incomeSavingsReserved: number;
  savingsReserved: number;
  billItems: Bill[];
}
