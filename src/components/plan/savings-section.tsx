import { AppButton } from "@/components/app-button";
import { CurrencyInput } from "@/components/currency-input";
import { SaveStatus } from "@/components/plan/save-status";
import { palette, ui } from "@/constants/design";
import { usePlan } from "@/context/plan-context";
import { formatCurrency } from "@/lib/format";
import { incomeRuleError } from "@/lib/money-movements";
import { savingsProgress } from "@/lib/plan";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Text, TextInput, View } from "react-native";

export function SavingsSection() {
  const { savingsTracker, updateSavings, contributeSavings, supportsSavingsTracker, supportsMoneyMovements, saveState } = usePlan();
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
  function submit(contribution: boolean, alreadyReflected = false) {
    if (!ready || submitting.current) return;
    try {
      if (contribution && !amount.trim()) throw new Error("Enter a savings contribution of at least $0.01.");
      if (contribution) contributeSavings(Number(amount), alreadyReflected);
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
    <Text style={ui.body}>Track money kept outside your spending balance. Adding new savings subtracts from your balance and safe to spend. The app records transfers; it does not move money between accounts.</Text>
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
      <Text style={ui.label}>Add savings</Text>
      <Text style={ui.body}>Record money you have moved out of your spending account. Any pending income set-asides are covered first.</Text>
      <CurrencyInput accessibilityLabel="Savings contribution" value={amount} onChangeText={setAmount} editable={ready && supportsMoneyMovements} />
      <AppButton title="Add savings" disabled={!ready || !supportsMoneyMovements} onPress={() => submit(true)} />
      <Text style={ui.body}>Already logged the transfer or checked your balance afterward?</Text>
      <AppButton title="Already reflected in my balance" variant="text" disabled={!ready || !supportsMoneyMovements} onPress={() => submit(true, true)} />
    </View>
    <IncomeSavingsRuleSection />
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Goal and existing savings</Text>
      <Text style={ui.body}>Set a goal or correct money already saved. These details do not change your balance. For a new transfer, use Add savings above.</Text>
      <Text style={ui.label}>Savings goal (optional)</Text>
      <CurrencyInput accessibilityLabel="Savings goal" value={goal} onChangeText={setGoal} editable={ready} />
      <Text style={ui.label}>Current savings</Text>
      <CurrencyInput accessibilityLabel="Current savings" value={current} onChangeText={setCurrent} editable={ready} />
      <AppButton title="Save savings details" disabled={!ready} onPress={() => submit(false)} />
    </View>
    <View style={ui.card}>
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

function IncomeSavingsRuleSection() {
  const { savingsTracker, setIncomeSavingsRule, supportsMoneyMovements, saveState } = usePlan();
  const [kind, setKind] = useState<"off" | "percentage" | "fixed">(savingsTracker.incomeRule?.kind ?? "off");
  const [value, setValue] = useState(String(savingsTracker.incomeRule?.value ?? ""));
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const started = useRef(false);
  const submitted = useRef(false);
  useEffect(() => {
    if (!pending) return;
    if (saveState !== "saved") started.current = true;
    else if (started.current) { setPending(false); started.current = false; submitted.current = false; }
  }, [pending, saveState]);
  const ready = supportsMoneyMovements && saveState === "saved" && !pending;
  function submit() {
    if (!ready || submitted.current) return;
    try {
      const rule = kind === "off" ? null : { kind, value: Number(value) };
      const problem = incomeRuleError(rule); if (problem) throw new Error(problem);
      if (JSON.stringify(rule) === JSON.stringify(savingsTracker.incomeRule ?? null)) return;
      setIncomeSavingsRule(rule);
      submitted.current = true; setPending(true); setError(""); Keyboard.dismiss();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save income target."); }
  }
  return <View style={ui.card}>
    <Text accessibilityRole="header" style={ui.sectionTitle}>Save from each income</Text>
    <Text style={ui.body}>Choose a percentage or amount for new income you log. Home will remind you to set it aside, and safe to spend will reserve it immediately. A savings goal alone does not create reminders.</Text>
    {(["off", "percentage", "fixed"] as const).map(option => <AppButton key={option}
      title={option === "off" ? "Off" : option === "percentage" ? "Percentage of income" : "Fixed amount per income"}
      selected={kind === option} variant={kind === option ? "primary" : "secondary"} disabled={!ready}
      onPress={() => { setKind(option); setError(""); }} />)}
    {kind !== "off" && <>
      <Text style={ui.label}>{kind === "percentage" ? "Percentage (up to 100)" : "Amount per income"}</Text>
      {kind === "fixed" ? <CurrencyInput accessibilityLabel="Savings per income" value={value} onChangeText={setValue} editable={ready} />
        : <TextInput accessibilityLabel="Savings percentage per income" value={value} onChangeText={setValue} editable={ready} keyboardType="decimal-pad" style={ui.input} />}
    </>}
    <Text style={ui.body}>Applies to future logged income only, up to the income amount and any remaining goal. Turning it off keeps existing reminders; skip them on Home if needed.</Text>
    <AppButton title="Save income savings target" disabled={!ready} onPress={submit} />
    {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
    {pending && <SaveStatus />}
  </View>;
}
