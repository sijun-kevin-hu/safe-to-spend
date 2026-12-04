import { PayFrequencyPicker, PaydayPicker, defaultPayPeriod } from "./pay-period-picker";
import { AppButton } from "@/components/app-button";
import { Screen } from "@/components/screen";
import { palette, ui } from "@/constants/design";
import { usePlan } from "@/context/plan-context";
import { payFrequencies } from "@/lib/pay-period";
import type { TrackingPreference } from "@/lib/plan";
import { useEffect, useState, type PropsWithChildren } from "react";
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

type OnboardingStep = "tracking" | "period" | "payday";

export function TrackingOnboarding({ children }: PropsWithChildren) {
  const { trackingPreference, setTrackingPreference, payPeriod, setPayPeriod, supportsPayPeriod } = usePlan();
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
    if (complete || !previousStep) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      setStep(previousStep);
      return true;
    });
    return () => listener.remove();
  }, [complete, previousStep]);

  function finish() {
    if (!trackingPreference) setTrackingPreference(choice);
    if (supportsPayPeriod && !payPeriod) setPayPeriod(period);
  }

  if (complete) return children;
  return <Screen>
    <Text style={ui.label}>Getting started · {steps.indexOf(step) + 1} of {steps.length}</Text>
    <Text accessibilityRole="header" style={ui.title}>{step === "tracking"
      ? "How would you like to track?"
      : step === "period" ? "How often do you get paid?" : "When’s your next payday?"}</Text>
    {step === "tracking" && <>
      <TrackingPreferencePicker value={choice} onChange={setChoice} />
      <AppButton title="Continue" onPress={() => {
        if (supportsPayPeriod && !payPeriod) setStep("period");
        else finish();
      }} />
    </>}
    {step === "period" && <PayFrequencyPicker value={period} onChange={value => {
      setPeriod(value);
      setStep("payday");
    }} />}
    {step === "payday" && <>
      <Text style={ui.body}>{payFrequencies.find(f => f.value === period.frequency)?.label}</Text>
      <PaydayPicker value={period} onChange={setPeriod} />
      <AppButton title="Get started" onPress={finish} />
    </>}
    {previousStep && <AppButton title="Back" variant="text" onPress={() => setStep(previousStep)} />}
  </Screen>;
}

const styles = StyleSheet.create({
  choices: { gap: 16 },
  choice: { ...ui.card, borderWidth: 2, borderColor: palette.border, gap: 12 },
  selected: { borderColor: palette.accent },
  badge: { alignSelf: "flex-start", backgroundColor: palette.soft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  badgeText: { color: palette.accent, fontSize: 13, fontWeight: "600" },
});
