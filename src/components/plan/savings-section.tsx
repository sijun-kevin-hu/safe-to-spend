import { AppButton } from "@/components/app-button";
import { CurrencyInput } from "@/components/currency-input";
import { SaveStatus } from "@/components/plan/save-status";
import { palette, ui } from "@/constants/design";
import { usePlan } from "@/context/plan-context";
import { formatCurrency } from "@/lib/format";
import { incomeRuleError, savingsToSetAside } from "@/lib/money-movements";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Text, View } from "react-native";

export function SavingsSection() {
  const { savingsTracker, updateSavings, contributeSavings, supportsSavingsTracker, supportsMoneyMovements, saveState } = usePlan();
  const [form, setForm] = useState<"add" | "total" | null>(null);
  const [current, setCurrent] = useState(String(savingsTracker.current));
  const [amount, setAmount] = useState("");
  const [alreadyReflected, setAlreadyReflected] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [visibleCount, setVisibleCount] = useState(20);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const saving = useRef(false);
  const submitting = useRef(false);
  useEffect(() => {
    if (!pending) return;
    if (saveState !== "saved") { saving.current = true; return; }
    if (saving.current) {
      saving.current = false;
      submitting.current = false;
      setPending(false);
      setAmount("");
      setForm(null);
    }
  }, [pending, saveState]);
  const ready = supportsSavingsTracker && saveState === "saved" && !pending;
  const reserved = savingsToSetAside(savingsTracker);
  function openForm(next: "add" | "total") {
    setForm(next); setError(""); setCurrent(String(savingsTracker.current));
    setAmount(""); setAlreadyReflected(false);
  }
  function submit() {
    if (!ready || submitting.current || !form) return;
    try {
      if (form === "add") {
        if (!amount.trim()) throw new Error("Enter an amount of at least $0.01.");
        contributeSavings(Number(amount), alreadyReflected);
      } else {
        // Keep legacy goal data for compatibility; it no longer limits new income savings.
        updateSavings(savingsTracker.goal === null ? "" : String(savingsTracker.goal), current);
        if (Math.round(Number(current) * 100) / 100 === savingsTracker.current) {
          setForm(null); setError(""); Keyboard.dismiss(); return;
        }
      }
      Keyboard.dismiss(); setError("");
      submitting.current = true; setPending(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to record savings."); }
  }
  return <>
    <Text accessibilityRole="header" style={ui.title}>Savings</Text>
    <Text style={ui.body}>Keep track of money you’ve put away.</Text>
    {!supportsSavingsTracker && <Text accessibilityRole="alert" style={ui.error}>Savings tracking is unavailable right now. Your existing savings history is preserved.</Text>}
    <View style={ui.card}>
      <Text style={ui.label}>Total saved</Text>
      <Text selectable style={[ui.money, { fontSize: 36 }]}>{formatCurrency(savingsTracker.current)}</Text>
      {reserved > 0 && <Text style={ui.body}>{formatCurrency(reserved)} reserved from income, ready to set aside on Home.</Text>}
      {form === null ? <>
        <AppButton title="Add savings" disabled={!ready || !supportsMoneyMovements} onPress={() => openForm("add")} />
        <AppButton title="Edit saved total" variant="text" disabled={!ready} onPress={() => openForm("total")} />
      </> : <>
        <Text accessibilityRole="header" style={ui.sectionTitle}>{form === "add" ? "How much did you put away?" : "Update your saved total"}</Text>
        <Text style={ui.body}>{form === "add"
          ? "Move the money in your banking app, then record it here."
          : "Enter everything you already have in savings. This won’t change your spending balance."}</Text>
        <Text style={ui.label}>{form === "add" ? "Amount saved" : "Total saved"}</Text>
        <CurrencyInput accessibilityLabel={form === "add" ? "Savings contribution" : "Current savings"}
          value={form === "add" ? amount : current} error={!!error} editable={ready}
          onChangeText={value => { form === "add" ? setAmount(value) : setCurrent(value); setError(""); }} />
        {form === "add" && <>
          <AppButton title={alreadyReflected ? "✓ Already included in my balance" : "Already included in my balance"}
            selected={alreadyReflected} variant="secondary" disabled={!ready}
            onPress={() => setAlreadyReflected(value => !value)} />
          <Text style={ui.body}>{alreadyReflected
            ? "Your spending balance will stay the same."
            : "This amount will be subtracted from your spending balance."}</Text>
        </>}
        {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
        <AppButton title={form === "add" ? "Record savings" : "Update total"} disabled={!ready} onPress={submit} />
        <AppButton title="Cancel" variant="text" disabled={!ready} onPress={() => { setForm(null); setError(""); Keyboard.dismiss(); }} />
        {pending && <SaveStatus />}
      </>}
    </View>
    <IncomeSavingsRuleSection />
    <AppButton title={showHistory ? "Hide savings history" : "View savings history"} variant="text"
      onPress={() => setShowHistory(value => !value)} />
    {showHistory && <View style={ui.card}>
      <Text accessibilityRole="header" style={ui.sectionTitle}>Savings history</Text>
      {!savingsTracker.contributions.length && <Text style={ui.body}>Your recorded savings will appear here.</Text>}
      {savingsTracker.contributions.slice(0, visibleCount).map(entry => <View key={entry.id} style={ui.row}>
        <Text style={ui.body}>{new Date(entry.createdAt).toLocaleDateString()}</Text>
        <Text selectable style={ui.money}>{formatCurrency(entry.amount)}</Text>
      </View>)}
      {visibleCount < savingsTracker.contributions.length && <AppButton title="Show older contributions" variant="text" onPress={() => setVisibleCount(count => count + 20)} />}
    </View>}
  </>;
}

function IncomeSavingsRuleSection() {
  const { savingsTracker, setIncomeSavingsRule, supportsMoneyMovements, saveState } = usePlan();
  const [kind, setKind] = useState<"off" | "percentage" | "fixed">(savingsTracker.incomeRule?.kind ?? "off");
  const [percentage, setPercentage] = useState(savingsTracker.incomeRule?.kind === "percentage" ? String(savingsTracker.incomeRule.value) : "");
  const [fixed, setFixed] = useState(savingsTracker.incomeRule?.kind === "fixed" ? String(savingsTracker.incomeRule.value) : "");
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
  const value = kind === "percentage" ? percentage : fixed;
  const rule = kind === "off" ? null : { kind, value: Number(value) };
  const dirty = JSON.stringify(rule) !== JSON.stringify(savingsTracker.incomeRule ?? null);
  const valid = !incomeRuleError(rule);
  function submit() {
    if (!ready || submitted.current) return;
    try {
      const problem = incomeRuleError(rule); if (problem) throw new Error(problem);
      setError(""); Keyboard.dismiss();
      if (!dirty) return;
      setIncomeSavingsRule(rule);
      submitted.current = true; setPending(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save settings."); }
  }
  return <View style={ui.card}>
    <Text accessibilityRole="header" style={ui.sectionTitle}>Save from each income</Text>
    <Text style={ui.body}>When you log income, reserve a little for savings.</Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {(["off", "percentage", "fixed"] as const).map(option => <View key={option} style={{ flex: 1 }}>
        <AppButton compact title={option === "off" ? "Off" : option === "percentage" ? "Percent" : "Amount"}
          selected={kind === option} variant={kind === option ? "primary" : "secondary"} disabled={!ready}
          onPress={() => { setKind(option); setError(""); }} />
      </View>)}
    </View>
    {kind !== "off" && <>
      <Text style={ui.label}>{kind === "percentage" ? "Percent of each income" : "Amount from each income"}</Text>
      <CurrencyInput accessibilityLabel={kind === "percentage" ? "Savings percentage per income" : "Savings per income"}
        value={value} symbol={kind === "percentage" ? "%" : "$"} error={!!error} editable={ready}
        onChangeText={next => { kind === "percentage" ? setPercentage(next) : setFixed(next); setError(""); }} />
      {valid && <View style={{ backgroundColor: palette.soft, borderRadius: 12, padding: 16, gap: 4 }}>
        <Text style={ui.label}>For {formatCurrency(1000)} of income</Text>
        <Text style={ui.body}>Set aside {formatCurrency(kind === "percentage" ? Number(value) * 10 : Math.min(1000, Number(value)))} for savings.</Text>
      </View>}
      <Text style={ui.body}>Home will remind you to move the money. Until then, it stays out of safe to spend.</Text>
    </>}
    {kind === "off" && <Text style={ui.body}>Add savings whenever you like. New income won’t create a set-aside.</Text>}
    {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
    {dirty && <AppButton title="Save settings" disabled={!ready} onPress={submit} />}
    <Text style={ui.body}>Changes apply to new income only.</Text>
    {savingsToSetAside(savingsTracker) > 0 && <Text style={ui.body}>Existing set-asides stay on Home until you complete or skip them.</Text>}
    {!supportsMoneyMovements && <Text accessibilityRole="alert" style={ui.error}>Income savings settings are unavailable right now.</Text>}
    {pending && <SaveStatus />}
  </View>;
}
