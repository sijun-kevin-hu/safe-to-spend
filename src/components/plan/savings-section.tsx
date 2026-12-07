import { AppButton } from "@/components/app-button";
import { CurrencyInput } from "@/components/currency-input";
import { SaveStatus } from "@/components/plan/save-status";
import { palette, ui } from "@/constants/design";
import { usePlan } from "@/context/plan-context";
import { formatCurrency } from "@/lib/format";
import { savingsProgress } from "@/lib/plan";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Text, View } from "react-native";

export function SavingsSection() {
  const { savingsTracker, updateSavings, contributeSavings, supportsSavingsTracker, saveState } = usePlan();
  const [goal, setGoal] = useState(savingsTracker.goal === null ? "" : String(savingsTracker.goal));
  const [current, setCurrent] = useState(String(savingsTracker.current));
  const [amount, setAmount] = useState("");
  const [visibleCount, setVisibleCount] = useState(20);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const saving = useRef(false);
  const submitting = useRef(false);
  useEffect(() => {
    if (saveState !== "saved") { saving.current = true; return; }
    if (saving.current) {
      saving.current = false;
      submitting.current = false;
      setPending(false);
      setAmount("");
      setCurrent(String(savingsTracker.current));
    }
  }, [saveState, savingsTracker.current]);
  const ready = supportsSavingsTracker && saveState === "saved" && !pending;
  const progress = savingsProgress(savingsTracker);
  function submit(contribution: boolean) {
    if (!ready || submitting.current) return;
    try {
      if (contribution && !amount.trim()) throw new Error("Enter a savings contribution of at least $0.01.");
      if (contribution) contributeSavings(Number(amount));
      else updateSavings(goal, current);
      Keyboard.dismiss();
      setError("");
      // Unchanged values cause no save cycle.
      if (contribution || (goal.trim() ? Math.round(Number(goal) * 100) / 100 : null) !== savingsTracker.goal || Math.round(Number(current) * 100) / 100 !== savingsTracker.current) {
        submitting.current = true;
        setPending(true);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to record savings."); }
  }
  return <>
    <Text accessibilityRole="header" style={ui.title}>Savings</Text>
    <Text style={ui.body}>Track your goal and money you’ve saved. Savings entries do not change your spending budget or tracked balance.</Text>
    {!supportsSavingsTracker && <Text accessibilityRole="alert" style={ui.error}>Savings tracking is unavailable right now. Your existing savings history is preserved.</Text>}
    <View style={ui.card}>
      <Text style={ui.label}>Current savings</Text>
      <Text selectable style={[ui.money, { fontSize: 32 }]}>{formatCurrency(savingsTracker.current)}</Text>
      {savingsTracker.goal !== null && savingsTracker.goal > 0 ? <>
        <Text style={ui.body}>{formatCurrency(savingsTracker.current)} of {formatCurrency(savingsTracker.goal)} · {Math.round(progress * 100)}%</Text>
        <View accessibilityRole="progressbar" accessibilityLabel="Savings progress" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
          style={{ height: 12, borderRadius: 6, backgroundColor: palette.soft, overflow: "hidden" }}>
          <View style={{ height: 12, width: `${progress * 100}%`, backgroundColor: palette.accent }} />
        </View>
      </> : <Text style={ui.body}>Add a goal to see your progress.</Text>}
    </View>
    <View style={ui.card}>
      <Text style={ui.label}>Savings goal (optional)</Text>
      <CurrencyInput accessibilityLabel="Savings goal" value={goal} onChangeText={setGoal} editable={ready} />
      <Text style={ui.label}>Current savings</Text>
      <CurrencyInput accessibilityLabel="Current savings" value={current} onChangeText={setCurrent} editable={ready} />
      <AppButton title="Save savings details" disabled={!ready} onPress={() => submit(false)} />
    </View>
    <View style={ui.card}>
      <Text style={ui.label}>Add savings</Text>
      <CurrencyInput accessibilityLabel="Savings contribution" value={amount} onChangeText={setAmount} editable={ready} />
      <AppButton title="Add savings" disabled={!ready} onPress={() => submit(true)} />
      {!!savingsTracker.contributions.length && <Text style={ui.body}>Contributions</Text>}
      {savingsTracker.contributions.slice(0, visibleCount).map(entry => <View key={entry.id} style={ui.row}>
        <Text style={ui.body}>{new Date(entry.createdAt).toLocaleDateString()}</Text>
        <Text selectable style={ui.money}>{formatCurrency(entry.amount)}</Text>
      </View>)}
      {visibleCount < savingsTracker.contributions.length && <AppButton title="Show older contributions" variant="text" onPress={() => setVisibleCount(count => count + 20)} />}
    </View>
    {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
    {pending && <SaveStatus />}
  </>;
}
