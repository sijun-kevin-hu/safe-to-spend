import { AppButton } from "@/components/app-button";
import { CurrencyInput } from "@/components/currency-input";
import { BillEditor } from "@/components/plan/bills-section";
import { SaveStatus } from "@/components/plan/save-status";
import { Screen } from "@/components/screen";
import { ui } from "@/constants/design";
import { formatCurrency } from "@/lib/format";
import { savingsAmountError } from "@/lib/plan";
import type { Bill } from "@/types/bill";
import { useCallback, useEffect, useState } from "react";
import { BackHandler, Keyboard, Text, View } from "react-native";

export type SetupDraft = { balance: string; bill: Bill | null; savingsGoal: string; savingsCurrent: string; keepSavings?: boolean };
type Step = "balance" | "bills" | "savings";

type GuidedSetupProps = {
  draft: SetupDraft;
  onChange: (draft: SetupDraft) => void;
  onBack: () => void;
  onFinish: (draft: SetupDraft | null) => void;
  supportsRecurringBills: boolean;
  supportsSavingsTracker: boolean;
  ready: boolean;
  existingBillCount: number;
  keepExistingSavings: boolean;
};

export function GuidedSetup({ draft, onChange, onBack, onFinish,
  supportsRecurringBills, supportsSavingsTracker, ready, existingBillCount, keepExistingSavings }: GuidedSetupProps) {
  const [step, setStep] = useState<Step>("balance");
  const [editingBill, setEditingBill] = useState(false);
  const [error, setError] = useState("");

  const back = useCallback(() => {
    Keyboard.dismiss();
    setError("");
    if (editingBill) setEditingBill(false);
    else if (step === "savings") setStep("bills");
    else if (step === "bills") setStep("balance");
    else onBack();
  }, [editingBill, step, onBack]);

  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      back();
      return true;
    });
    return () => listener.remove();
  }, [back]);

  function nextBill(value: SetupDraft) {
    Keyboard.dismiss();
    onChange(value);
    if (supportsSavingsTracker) setStep("savings");
    else onFinish(value);
  }

  return <Screen key={`${step}-${editingBill}`}>
    <Text style={ui.label}>{step === "balance" ? "Your starting point" : "Optional · Change anytime in Plan"}</Text>
    {step === "balance" && <>
      <Text accessibilityRole="header" style={ui.title}>What’s your balance?</Text>
      <Text style={ui.body}>Use your spending-account balance, excluding money already in savings.</Text>
      <View style={ui.card}>
        <Text style={ui.label}>Current balance</Text>
        <CurrencyInput accessibilityLabel="Starting balance" value={draft.balance} error={!!error}
          onChangeText={balance => { onChange({ ...draft, balance }); setError(""); }} />
        {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
      </View>
      <AppButton title="Continue" onPress={() => {
        const value = Number(draft.balance);
        if (!draft.balance.trim() || !Number.isFinite(value) || Math.abs(value) > 1e12) {
          setError("Enter your current balance.");
          return;
        }
        Keyboard.dismiss();
        setError("");
        setStep("bills");
      }} />
      <AppButton title="Set up later" variant="text" disabled={!ready} onPress={() => { Keyboard.dismiss(); onFinish(null); }} />
    </>}
    {step === "bills" && (editingBill ? <BillEditor editor={{ mode: "add", bill: draft.bill ?? undefined }}
      ready={supportsSavingsTracker || ready} supportsRecurringBills={supportsRecurringBills} submitLabel="Use this bill"
      onSave={bill => { setEditingBill(false); nextBill({ ...draft, bill }); }}
      onCancel={() => setEditingBill(false)} /> : <>
      <Text accessibilityRole="header" style={ui.title}>Any bills coming up?</Text>
      <Text style={ui.body}>{existingBillCount
        ? `${existingBillCount} ${existingBillCount === 1 ? "bill is" : "bills are"} already in Plan. Add another?`
        : "Add one now. Add the rest in Plan."}</Text>
      {draft.bill && <View style={ui.card}>
        <Text style={ui.sectionTitle}>{draft.bill.name}</Text>
        <Text style={ui.money}>{formatCurrency(draft.bill.amount)}</Text>
      </View>}
      {draft.bill ? <>
        <AppButton title="Continue" disabled={!supportsSavingsTracker && !ready} onPress={() => nextBill(draft)} />
        <AppButton title="Edit bill" variant="secondary" onPress={() => setEditingBill(true)} />
      </> : <AppButton title="Add a bill" onPress={() => setEditingBill(true)} />}
      <AppButton title="Skip for now" variant="text" disabled={!supportsSavingsTracker && !ready} onPress={() => nextBill({ ...draft, bill: null })} />
    </>)}
    {step === "savings" && <>
      <Text accessibilityRole="header" style={ui.title}>A savings goal?</Text>
      <Text style={ui.body}>Enter money already saved outside your spending balance. You can add new savings and choose an income savings target in Plan.</Text>
      <View style={ui.card}>
        <Text style={ui.label}>Savings goal (optional)</Text>
        <CurrencyInput accessibilityLabel="Savings goal" value={draft.savingsGoal} error={!!error}
          onChangeText={savingsGoal => { onChange({ ...draft, savingsGoal }); setError(""); }} />
        <Text style={ui.label}>Current savings</Text>
        <CurrencyInput accessibilityLabel="Current savings" value={draft.savingsCurrent} error={!!error}
          onChangeText={savingsCurrent => { onChange({ ...draft, savingsCurrent }); setError(""); }} />
        {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
      </View>
      <AppButton title="Save savings details" disabled={!ready} onPress={() => {
        const message = savingsAmountError(draft.savingsGoal, true) || savingsAmountError(draft.savingsCurrent);
        if (message) { setError(message); return; }
        Keyboard.dismiss();
        onFinish(draft);
      }} />
      <AppButton title={keepExistingSavings ? "Keep current savings" : "Skip for now"} variant="text" disabled={!ready} onPress={() => {
        Keyboard.dismiss();
        onFinish({ ...draft, keepSavings: true });
      }} />
    </>}
    {!editingBill && <AppButton title="Back" variant="text" onPress={back} />}
    {!ready && <SaveStatus />}
  </Screen>;
}
