import { billsReserved as reserveBills, periodEnd, needsPlanReview, planReviewError, type PayPeriod } from "@/lib/pay-period";
import { toDateOnly } from "@/lib/format";
import { AppState } from "react-native";
import { importHistory } from "@/lib/activity-csv";
import { reviseActivity, type ActivityEdit } from "@/lib/activity";
import { AppButton } from "@/components/app-button";
import { palette, ui } from "@/constants/design";
import { Autosave, type SaveState } from "@/lib/autosave";
import { receiveTransaction, payBill as recordBillPayment, saveMoney, movementTracker, pendingSavings,
  savingsToSetAside, incomeRuleError, reconcileSavings } from "@/lib/money-movements";
import {
  initialSavingsTracker, savingsAmountError,
  type SavingsTracker, type IncomeSavingsRule, type TransactionKind,
  updateTrackingBalance, type TrackingPreference, type TrackingState,
  type PlanInput,
  type StoredPlan,
} from "@/lib/plan";
import { useBillReminders } from "@/lib/bill-reminders";
import { useRetireSavingsReminders } from "@/lib/savings-reminders";
import { requestPlan } from "@/lib/plan-api";
import type { Bill } from "@/types/bill";
import {
  createContext, useContext, useEffect, useRef, useState,
  type Dispatch, type PropsWithChildren, type SetStateAction,
} from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useAuth } from "./auth-context";

type PlanContextValue = {
  supportsMoneyMovements: boolean;
  savingsReserved: number;
  pendingSavings: ReturnType<typeof pendingSavings>;
  setIncomeSavingsRule: (rule: IncomeSavingsRule | null) => void;
  skipIncomeSavings: (targetId: string) => void;
  setAsideIncomeSavings: (targetId: string, alreadyReflected: boolean) => void;
  payBill: (id: string, alreadyReflected: boolean) => void;
  payPeriod: PayPeriod | null;
  setPayPeriod: (value: PayPeriod) => void;
  supportsPayPeriod: boolean;
  supportsIrregularPeriods: boolean;
  reviewDue: boolean;
  reviewPlan: (balance: number, endDate: string) => void;
  billsReserved: number;
  periodEnd: string | null;
  saveState: SaveState;
  supportsCsvImport: boolean;
  importActivity: (entries: TrackingState["purchases"]) => void;
  supportsActivityEditing: boolean;
  previewActivity: (id: string, edit: ActivityEdit | null) => TrackingState;
  changeActivity: (id: string, edit: ActivityEdit | null) => void;
  supportsSavingsTracker: boolean;
  savingsTracker: SavingsTracker;
  updateSavings: (goal: string, current: string) => void;
  contributeSavings: (amount: number, alreadyReflected?: boolean) => void;
  billReminder: ReturnType<typeof useBillReminders>;
  savingsMessage: string;
  dismissSavingsMessage: () => void;
  supportsIncome: boolean;
  supportsRecurringBills: boolean;
  balance: string;
  trackingPreference: TrackingPreference | null;
  setTrackingPreference: Dispatch<SetStateAction<TrackingPreference | null>>;
  balanceUpdatedAt: string | null;
  purchases: TrackingState["purchases"];
  updateBalance: (value: number) => void;
  addTransaction: (kind: TransactionKind, amount: number, note?: string) => void;
  billItems: Bill[];
  setBillItems: Dispatch<SetStateAction<Bill[]>>;
};

const PlanContext = createContext<PlanContextValue | undefined>(undefined);

export function PlanProvider({ children }: PropsWithChildren) {
  const { session, signOut } = useAuth();
  const [initialPlan, setInitialPlan] = useState<StoredPlan | null>(null);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const userId = session!.user.id;

  useEffect(() => {
    let active = true;
    setLoadError("");
    requestPlan(userId).then((plan) => {
      if (active) setInitialPlan(plan);
    }).catch(() => {
      if (active) setLoadError("Unable to load your plan. Check your connection and retry.");
    });
    return () => { active = false; };
  }, [userId, attempt]);

  if (!initialPlan) {
    return (
      <View style={styles.loading}>
        {loadError ? <>
          <Text accessibilityRole="alert" style={ui.error}>{loadError}</Text>
          <AppButton title="Retry" onPress={() => setAttempt((value) => value + 1)} />
          <AppButton title="Sign out" variant="text" onPress={() => {
            void signOut().catch(() => setLoadError("Unable to sign out. Please retry."));
          }} />
        </> : <ActivityIndicator accessibilityLabel="Loading your plan" />}
      </View>
    );
  }

  return <EditablePlan initialPlan={initialPlan} userId={userId}>{children}</EditablePlan>;
}

function EditablePlan({ initialPlan, userId, children }: PropsWithChildren<{
  initialPlan: StoredPlan;
  userId: string;
}>) {
  const [payPeriod, setPayPeriod] = useState<PayPeriod | null>(initialPlan.payPeriod ?? null);
  const [today, setToday] = useState(() => toDateOnly(new Date()));
  useEffect(() => {
    const refresh = () => setToday(toDateOnly(new Date()));
    const timer = setInterval(refresh, 30000);
    const subscription = AppState.addEventListener("change", state => { if (state === "active") refresh(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, []);
  const [trackingPreference, setTrackingPreference] = useState(initialPlan.trackingPreference);
  const [tracking, setTracking] = useState<TrackingState>({
    activityRevision: initialPlan.activityRevision ?? 0,
    balance: initialPlan.balance,
    balanceUpdatedAt: initialPlan.balanceUpdatedAt,
    purchases: initialPlan.purchases,
    incomeSavingsReserved: initialPlan.incomeSavingsReserved ?? 0,
  });
  const balance = String(tracking.balance);
  function updateBalance(value: number) {
    const now = new Date().toISOString();
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setTracking((current) => updateTrackingBalance(current, value, now, id));
  }
  function addTransaction(kind: TransactionKind, amount: number, note = "") {
    if (kind === "income" && !initialPlan.supportsIncome) return;
    if (pendingAction.current || saveState !== "saved") throw new Error("Wait for your plan to finish saving.");
    const transaction = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      amount: Math.round(amount * 100) / 100,
      kind,
      note: note.trim(),
      createdAt: new Date().toISOString(),
    };
    const next = receiveTransaction(tracking, savingsTracker, transaction);
    pendingAction.current = true;
    setTracking(next.tracking); setSavingsTracker(next.tracker);
  }
  const [savingsTracker, setSavingsTracker] = useState(() => initialSavingsTracker(initialPlan));
  const [billItems, setBillItems] = useState(initialPlan.billItems);
  const [reminderBills, setReminderBills] = useState(initialPlan.billItems);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [savingsMessage, setSavingsMessage] = useState("");
  const pendingContribution = useRef<string | null>(null);
  const pendingAction = useRef(false);
  const queue = useRef<Autosave<PlanInput> | null>(null);
  const validBalance = !!balance.trim() && Number.isFinite(Number(balance));
  const legacySavings = {
    savingsAmount: initialPlan.savingsAmount,
    savingsPercentage: initialPlan.savingsPercentage,
    savingsIncomeAmount: initialPlan.savingsIncomeAmount ?? null,
    savingsIncomePercentage: initialPlan.savingsIncomePercentage ?? null,
  };
  const initialInput: PlanInput = {
    ...(initialPlan.supportsMoneyMovements ? { moneyMovementVersion: 2 as const } : {}),
    activityRevision: initialPlan.activityRevision ?? 0,
    balance: initialPlan.balance,
    trackingPreference: initialPlan.trackingPreference,
    payPeriod: initialPlan.payPeriod ?? null,
    balanceUpdatedAt: initialPlan.balanceUpdatedAt,
    purchases: initialPlan.purchases,
    ...legacySavings,
    ...(initialPlan.supportsSavingsTracker ? { savingsTracker: initialSavingsTracker(initialPlan) } : {}),
    incomeSavingsReserved: initialPlan.incomeSavingsReserved ?? 0,
    billItems: initialPlan.billItems,
  };

  // Initialize from the loaded plan without overwriting it on mount.
  useEffect(() => {
    const autosave = new Autosave(initialInput, async (plan) => {
      await requestPlan(userId, plan);
      setReminderBills(plan.billItems);
      if (pendingContribution.current && plan.savingsTracker?.contributions.some(entry => entry.id === pendingContribution.current)) {
        pendingContribution.current = null;
        setSavingsMessage("Savings contribution recorded.");
      }
    }, setSaveState);
    queue.current = autosave;
    return () => { autosave.dispose(); queue.current = null; };
  }, [initialPlan, userId]);

  useEffect(() => {
    queue.current?.update(validBalance ? {
      ...(initialPlan.supportsMoneyMovements ? { moneyMovementVersion: 2 as const } : {}),
      activityRevision: tracking.activityRevision ?? 0,
      balance: Number(balance),
      trackingPreference,
      payPeriod,
      balanceUpdatedAt: tracking.balanceUpdatedAt,
      purchases: tracking.purchases,
      ...legacySavings,
      ...(initialPlan.supportsSavingsTracker ? { savingsTracker } : {}),
      incomeSavingsReserved: tracking.incomeSavingsReserved ?? 0,
      billItems,
    } : null);
  }, [
    balance,
    validBalance,
    trackingPreference,
    payPeriod,
    tracking,
    savingsTracker,
    billItems,
  ]);

  const billReminder = useBillReminders(userId, reminderBills, today);
  // Cancel reminders for the retired allocation tasks, including previously scheduled alerts.
  useRetireSavingsReminders(userId);
  useEffect(() => { if (saveState === "saved") pendingAction.current = false; }, [saveState]);

  function requireSavingsReady() {
    if (!initialPlan.supportsSavingsTracker) throw new Error("Savings tracking is unavailable right now. Please try again later.");
    if (pendingAction.current || saveState !== "saved") throw new Error("Wait for your plan to finish saving.");
  }
  function updateSavings(goal: string, current: string) {
    requireSavingsReady();
    const error = savingsAmountError(goal, true) || savingsAmountError(current);
    if (error) throw new Error(error);
    setSavingsTracker(value => ({ ...value,
      goal: goal.trim() ? Math.round(Number(goal) * 100) / 100 : null,
      current: Math.round(Number(current) * 100) / 100,
    }));
  }
  function requireMovementReady() {
    requireSavingsReady();
    if (!initialPlan.supportsMoneyMovements) throw new Error("Update the app and API before recording payments or savings transfers.");
  }
  function contributeSavings(amount: number, alreadyReflected = false, targetId?: string) {
    requireMovementReady();
    if (targetId && !pendingSavings(savingsTracker).some(t => t.id === targetId)) throw new Error("This savings reminder is already complete.");
    const contribution = { id: `savings-${Date.now()}-${Math.random().toString(36).slice(2)}`, amount, createdAt: new Date().toISOString() };
    const next = saveMoney(tracking, savingsTracker, contribution, alreadyReflected, targetId);
    pendingAction.current = true;
    pendingContribution.current = contribution.id;
    setSavingsTracker(next.tracker); setTracking(next.tracking);
  }
  function setAsideIncomeSavings(targetId: string, alreadyReflected: boolean) {
    const target = pendingSavings(savingsTracker).find(t => t.id === targetId);
    if (!target) throw new Error("This savings reminder is already complete.");
    contributeSavings(target.remaining, alreadyReflected, targetId);
  }
  function setIncomeSavingsRule(rule: IncomeSavingsRule | null) {
    requireMovementReady();
    const error = incomeRuleError(rule); if (error) throw new Error(error);
    if (JSON.stringify(savingsTracker.incomeRule ?? null) === JSON.stringify(rule)) return;
    pendingAction.current = true;
    setSavingsTracker({ ...movementTracker(savingsTracker), incomeRule: rule });
  }
  function skipIncomeSavings(targetId: string) {
    requireMovementReady();
    if (!pendingSavings(savingsTracker).some(t => t.id === targetId)) throw new Error("This savings reminder is already complete.");
    pendingAction.current = true;
    setSavingsTracker({ ...movementTracker(savingsTracker), incomeTargets: savingsTracker.incomeTargets!.map(t => t.id === targetId ? { ...t, dismissed: true } : t) });
    setTracking(current => ({ ...current, activityRevision: (current.activityRevision ?? 0) + 1 }));
  }
  function payBill(id: string, alreadyReflected: boolean) {
    requireMovementReady();
    if (!billItems.some(b => b.id === id)) throw new Error("This bill is already marked paid.");
    const now = new Date().toISOString(), token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const next = recordBillPayment(tracking, savingsTracker, billItems, id, alreadyReflected, now, `bill-payment-${token}`, `bill-${token}`);
    pendingAction.current = true;
    setTracking(next.tracking); setSavingsTracker(next.tracker); setBillItems(next.bills);
  }

  function reviewPlan(value: number, endDate: string) {
    if (pendingAction.current || saveState !== "saved") throw new Error("Wait for your plan to finish saving.");
    if (!initialPlan.supportsIrregularPeriods || payPeriod?.frequency !== "irregular") throw new Error("Irregular planning is not available yet.");
    const error = planReviewError(String(value), endDate, toDateOnly(new Date()));
    if (error) throw new Error(error);
    pendingAction.current = true;
    const amount = Math.round(value * 100) / 100;
    if (!tracking.balanceUpdatedAt || amount !== tracking.balance) updateBalance(amount);
    setPayPeriod({ frequency: "irregular", nextPayday: endDate });
  }

  function previewActivity(id: string, edit: ActivityEdit | null) {
    const next = reviseActivity(tracking, id, edit);
    reconcileSavings(savingsTracker, tracking.purchases, next.purchases);
    return next;
  }
  function changeActivity(id: string, edit: ActivityEdit | null) {
    if (pendingAction.current || saveState !== "saved") throw new Error("Wait for your plan to finish saving.");
    if (!initialPlan.supportsActivityEditing) throw new Error("Activity editing is not available yet.");
    const next = previewActivity(id, edit);
    pendingAction.current = true;
    setSavingsTracker(reconcileSavings(savingsTracker, tracking.purchases, next.purchases));
    setTracking(next);
  }

  function importActivity(entries: TrackingState["purchases"]) {
    if (pendingAction.current || saveState !== "saved") throw new Error("Wait for your plan to finish saving.");
    if (!initialPlan.supportsCsvImport) throw new Error("CSV importing is not available on this server yet.");
    const next = importHistory(tracking, entries);
    if (next === tracking) throw new Error("These transactions have already been imported.");
    pendingAction.current = true;
    setTracking(next);
  }

  return (
    <PlanContext.Provider value={{
      supportsMoneyMovements: initialPlan.supportsMoneyMovements === true,
      savingsReserved: savingsToSetAside(savingsTracker), pendingSavings: pendingSavings(savingsTracker),
      setIncomeSavingsRule, skipIncomeSavings, setAsideIncomeSavings, payBill,
      payPeriod, setPayPeriod, supportsPayPeriod: initialPlan.supportsPayPeriod === true,
      supportsIrregularPeriods: initialPlan.supportsIrregularPeriods === true,
      reviewDue: needsPlanReview(payPeriod, today), reviewPlan,
      billsReserved: reserveBills(billItems, payPeriod, today),
      periodEnd: payPeriod ? periodEnd(payPeriod, today) : null,
      supportsCsvImport: initialPlan.supportsCsvImport === true, importActivity,
      supportsActivityEditing: initialPlan.supportsActivityEditing === true, previewActivity, changeActivity,
      supportsSavingsTracker: initialPlan.supportsSavingsTracker === true, savingsTracker, updateSavings, contributeSavings, billReminder,
      savingsMessage, dismissSavingsMessage: () => setSavingsMessage(""),
      saveState, balance, trackingPreference, setTrackingPreference,
      supportsIncome: initialPlan.supportsIncome,
      supportsRecurringBills: initialPlan.supportsRecurringBills,
      balanceUpdatedAt: tracking.balanceUpdatedAt, purchases: tracking.purchases,
      updateBalance, addTransaction,
      billItems, setBillItems,
    }}>
      {children}
    </PlanContext.Provider>
  );
}

export function usePlan() {
  const context = useContext(PlanContext);
  if (!context) throw new Error("usePlan must be used inside PlanProvider");
  return context;
}

const styles = StyleSheet.create({
  loading: { flex: 1, justifyContent: "center", padding: 28, gap: 16, backgroundColor: palette.background },
});
