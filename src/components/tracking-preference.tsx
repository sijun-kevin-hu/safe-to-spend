import { PayFrequencyPicker, PaydayPicker, defaultPayPeriod } from "./pay-period-picker";
import { GuidedSetup, type SetupDraft } from "@/components/guided-setup";
import { SaveStatus } from "@/components/plan/save-status";
import { AppButton } from "@/components/app-button";
import { Screen } from "@/components/screen";
import { palette, ui } from "@/constants/design";
import { usePlan } from "@/context/plan-context";
import { toDateOnly } from "@/lib/format";
import { payFrequencies } from "@/lib/pay-period";
import type { TrackingPreference } from "@/lib/plan";
import { useEffect, useRef, useState, type PropsWithChildren } from "react";
import { BackHandler, StyleSheet, Text, View } from "react-native";

const choices = [
  { value: "purchases", title: "Log purchases & income", description: "Log money in and out. See what’s safe to spend as you go." },
  { value: "balance", title: "Update my balance", description: "Prefer fewer entries? Check in with your current balance instead." },
] as const;

export function TrackingPreferencePicker({ value, onChange }: {
  value: TrackingPreference | null;
  onChange: (value: TrackingPreference) => void;
}) {
  return <View style={styles.choices}>
    {choices.map((choice) => <View key={choice.value} style={[
      styles.choice, value === choice.value && styles.selected,
    ]}>
      {choice.value === "purchases" && <View style={styles.badge}>
        <Text style={styles.badgeText}>Recommended</Text>
      </View>}
      <AppButton title={`${value === choice.value ? "✓ " : ""}${choice.title}`}
        selected={value === choice.value}
        variant={value === choice.value ? "primary" : "secondary"}
        onPress={() => onChange(choice.value)} />
      <Text style={ui.body}>{choice.description}</Text>
    </View>)}
  </View>;
}

type OnboardingStep = "tracking" | "period" | "payday" | "setup";

export function TrackingOnboarding({ children }: PropsWithChildren) {
  const { trackingPreference, setTrackingPreference, payPeriod, setPayPeriod, supportsPayPeriod, supportsIrregularPeriods,
    balance, balanceUpdatedAt, purchases, billItems, updateBalance, setBillItems,
    savingsTracker, supportsRecurringBills, supportsSavingsTracker, updateSavings, saveState } = usePlan();
  const [needsGuide] = useState(() => !trackingPreference);
  const [replayingSetup] = useState(() => !!balanceUpdatedAt || Number(balance) !== 0 || purchases.length > 0 || billItems.length > 0);
  const [setupDraft, setSetupDraft] = useState<SetupDraft>(() => ({
    balance: balanceUpdatedAt || Number(balance) !== 0 ? balance : "",
    bill: null,
    savingsGoal: savingsTracker.goal === null ? "" : String(savingsTracker.goal),
    savingsCurrent: String(savingsTracker.current),
  }));
  const [periodError, setPeriodError] = useState("");
  const [finishing, setFinishing] = useState(false);
  const submitted = useRef(false);
  const saveStarted = useRef(false);
  const [period, setPeriod] = useState(() => payPeriod ?? defaultPayPeriod());
  const [choice, setChoice] = useState<TrackingPreference>("purchases");
  const [step, setStep] = useState<OnboardingStep>(trackingPreference ? "period" : "tracking");
  const previousStep = step === "payday" ? "period" : step === "period" && !trackingPreference ? "tracking" : null;
  const complete = !!trackingPreference && (!!payPeriod || !supportsPayPeriod);
  const steps: OnboardingStep[] = [
    ...(!trackingPreference ? ["tracking" as const] : []),
    ...(supportsPayPeriod && !payPeriod ? ["period" as const, "payday" as const] : []),
  ];

  useEffect(() => {
    if (complete || finishing || step === "setup" || !previousStep) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      setStep(previousStep);
      return true;
    });
    return () => listener.remove();
  }, [complete, finishing, step, previousStep]);

  useEffect(() => {
    if (!finishing) return;
    if (saveState !== "saved") saveStarted.current = true;
    else if (saveStarted.current) setFinishing(false);
  }, [finishing, saveState]);

  function finish(draft: SetupDraft | null = null) {
    if (submitted.current || saveState !== "saved") return;
    submitted.current = true;
    setFinishing(true);
    if (!trackingPreference) setTrackingPreference(choice);
    if (supportsPayPeriod && !payPeriod) setPayPeriod(period);
    if (draft) {
      if (!balanceUpdatedAt || Number(draft.balance) !== Number(balance)) updateBalance(Number(draft.balance));
      const bill = draft.bill;
      if (bill) setBillItems(current => [...current, bill]);
      if (supportsSavingsTracker && !draft.keepSavings) {
        updateSavings(draft.savingsGoal, draft.savingsCurrent);
      }
    }
  }

  function start() {
    if (period.frequency === "irregular" && period.nextPayday <= toDateOnly(new Date())) {
      setPeriodError("Choose a future end date."); return;
    }
    if (needsGuide) setStep("setup");
    else finish();
  }

  if (finishing) return <Screen>
    <Text accessibilityRole="header" style={ui.title}>Saving your setup</Text>
    <SaveStatus />
  </Screen>;
  if (complete) return children;
  if (step === "setup") return <GuidedSetup draft={setupDraft} onChange={setSetupDraft}
    onBack={() => setStep(supportsPayPeriod && !payPeriod ? "payday" : "tracking")}
    onFinish={finish} supportsRecurringBills={supportsRecurringBills} supportsSavingsTracker={supportsSavingsTracker}
    ready={saveState === "saved"} existingBillCount={billItems.length} keepExistingSavings={replayingSetup} />;
  return <Screen>
    <Text style={ui.label}>Your preferences · {steps.indexOf(step) + 1} of {steps.length}</Text>
    <Text accessibilityRole="header" style={ui.title}>{step === "tracking"
      ? "How would you like to track?"
      : step === "period" ? "How often do you get paid?"
      : period.frequency === "irregular" ? "How long should this money last?" : "When’s your next payday?"}</Text>
    {step === "tracking" && <>
      <TrackingPreferencePicker value={choice} onChange={setChoice} />
      <AppButton title="Continue" disabled={saveState !== "saved"} onPress={() => {
        if (supportsPayPeriod && !payPeriod) setStep("period");
        else start();
      }} />
    </>}
    {step === "period" && <>
      <PayFrequencyPicker value={period} onChange={value => { setPeriod(value); setPeriodError(""); }} allowIrregular={supportsIrregularPeriods} />
      <AppButton title="Continue" disabled={saveState !== "saved"} onPress={() => setStep("payday")} />
    </>}
    {step === "payday" && <>
      <Text style={ui.body}>{payFrequencies.find(f => f.value === period.frequency)?.label}</Text>
      <PaydayPicker value={period} onChange={value => { setPeriod(value); setPeriodError(""); }} />
      {!!periodError && <Text accessibilityRole="alert" style={ui.error}>{periodError}</Text>}
      <AppButton title={needsGuide ? "Continue" : "Get started"} onPress={start} disabled={saveState !== "saved"} />
    </>}
    {previousStep && <AppButton title="Back" variant="text" onPress={() => setStep(previousStep)} />}
    {saveState !== "saved" && <SaveStatus />}
  </Screen>;
}

const styles = StyleSheet.create({
  choices: { gap: 16 },
  choice: { ...ui.card, borderWidth: 2, borderColor: palette.border, gap: 12 },
  selected: { borderColor: palette.accent },
  badge: { alignSelf: "flex-start", backgroundColor: palette.soft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  badgeText: { color: palette.accent, fontSize: 13, fontWeight: "600" },
});
