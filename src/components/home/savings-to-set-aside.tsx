import { AppButton } from "@/components/app-button";
import { SaveStatus } from "@/components/plan/save-status";
import { palette, ui } from "@/constants/design";
import { usePlan } from "@/context/plan-context";
import { formatCurrency } from "@/lib/format";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";

export function SavingsToSetAside({ embedded = false }: { embedded?: boolean } = {}) {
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
  return <View style={embedded ? { gap: 12, padding: 16, backgroundColor: palette.savingsSoft, borderRadius: 16 } : ui.card}>
    <View style={ui.row}>
      <Text accessibilityRole="header" style={[ui.sectionTitle, { flex: 1 }]}>To set aside</Text>
      <Text accessible={false} style={{ color: palette.savings, fontSize: 28 }}>↗</Text>
    </View>
    <Text style={ui.body}>Move it in your bank, then mark it done.</Text>
    {pendingSavings.length > 1 && <Text style={ui.label}>{formatCurrency(savingsReserved)} total · {pendingSavings.length} set-asides</Text>}
    {pendingSavings.map(target => {
      const income = purchases.find(entry => entry.id === target.incomeId);
      return <View key={target.id} style={{ gap: 8, paddingTop: 8 }}>
        <Text selectable style={[ui.money, { fontSize: 28, color: palette.savings }]}>{formatCurrency(target.remaining)}</Text>
        <Text numberOfLines={2} style={ui.body}>{income?.note || "Income"} · {new Date(target.createdAt).toLocaleDateString()}</Text>
        <AppButton title="✓ Mark set aside" disabled={!ready} onPress={() => act(target.id, "save")} />
        {selected === target.id ? <>
          <AppButton title="Balance already includes this" variant="secondary" disabled={!ready} onPress={() => act(target.id, "reflected")} />
          <AppButton title="Skip this set-aside" variant="text" disabled={!ready} onPress={() => act(target.id, "skip")} />
          <AppButton title="Close options" variant="text" disabled={!ready} onPress={() => setSelected(null)} />
        </> : <AppButton title="More options" variant="text" disabled={!ready} onPress={() => setSelected(target.id)} />}
      </View>;
    })}
    {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
    {pending && <SaveStatus />}
  </View>;
}
