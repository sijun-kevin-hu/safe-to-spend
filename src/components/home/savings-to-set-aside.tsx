import { AppButton } from "@/components/app-button";
import { SaveStatus } from "@/components/plan/save-status";
import { ui } from "@/constants/design";
import { usePlan } from "@/context/plan-context";
import { formatCurrency } from "@/lib/format";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";

export function SavingsToSetAside() {
  const { pendingSavings, savingsReserved, purchases, setAsideIncomeSavings, skipIncomeSavings,
    saveState, supportsMoneyMovements } = usePlan();
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const started = useRef(false);
  const submitted = useRef(false);
  useEffect(() => {
    if (!pending) return;
    if (saveState !== "saved") started.current = true;
    else if (started.current) { setPending(false); started.current = false; submitted.current = false; }
  }, [saveState, pending]);
  if (!pendingSavings.length && !pending) return null;
  const ready = supportsMoneyMovements && saveState === "saved" && !pending;
  function act(id: string, action: "save" | "reflected" | "skip") {
    if (!ready || submitted.current) return;
    try {
      if (action === "skip") skipIncomeSavings(id);
      else setAsideIncomeSavings(id, action === "reflected");
      submitted.current = true; setPending(true); setError(""); setSelected(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to update savings."); }
  }
  return <View style={ui.card}>
    <Text accessibilityRole="header" style={ui.sectionTitle}>Savings to set aside</Text>
    <Text style={ui.money}>{formatCurrency(savingsReserved)}</Text>
    <Text style={ui.body}>Already excluded from safe to spend. After you move the money, mark it set aside to update your balance and saved total. The app does not move money for you.</Text>
    {pendingSavings.map(target => {
      const income = purchases.find(entry => entry.id === target.incomeId);
      return <View key={target.id} style={{ gap: 8, paddingTop: 8 }}>
        <Text style={ui.label}>{formatCurrency(target.remaining)} · {income?.note || "Income"}</Text>
        <Text style={ui.body}>{new Date(target.createdAt).toLocaleDateString()} · from {formatCurrency(income?.amount ?? 0)}</Text>
        {selected === target.id ? <>
          <Text style={ui.body}>Has your balance already been updated to include this transfer?</Text>
          <AppButton title="Set aside and subtract from balance" disabled={!ready} onPress={() => act(target.id, "save")} />
          <AppButton title="Already reflected in my balance" variant="secondary" disabled={!ready} onPress={() => act(target.id, "reflected")} />
          <AppButton title="Skip this set-aside" variant="text" disabled={!ready} onPress={() => act(target.id, "skip")} />
          <AppButton title="Cancel" variant="text" disabled={!ready} onPress={() => setSelected(null)} />
        </> : <AppButton title="Mark set aside" variant="secondary" disabled={!ready} onPress={() => setSelected(target.id)} />}
      </View>;
    })}
    {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
    {pending && <SaveStatus />}
  </View>;
}
