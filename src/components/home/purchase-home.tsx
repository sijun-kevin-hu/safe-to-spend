import { SavingsToSetAside } from "@/components/home/savings-to-set-aside";
import { SpendingRoom } from "@/components/home/spending-room";
import { Snackbar } from "@/components/snackbar";
import { AppButton } from "@/components/app-button";
import { CurrencyInput } from "@/components/currency-input";
import { SaveStatus } from "@/components/plan/save-status";
import { Screen } from "@/components/screen";
import { palette, ui } from "@/constants/design";
import { usePlan } from "@/context/plan-context";
import { formatCurrency } from "@/lib/format";
import type { TransactionKind } from "@/lib/plan";
import { useEffect, useRef, useState } from "react";
import { Keyboard, StyleSheet, Text, TextInput, View } from "react-native";

export function PurchaseHome() {
  const { savingsMessage, dismissSavingsMessage } = usePlan();
  return <><Screen><ActivityContent /></Screen>
    {!!savingsMessage && <Snackbar message={savingsMessage} onDismiss={dismissSavingsMessage} />}</>;
}

export function ActivityContent({ compact = false, onSaved }: {
  compact?: boolean;
  onSaved?: (message: string) => void;
} = {}) {
  const { balanceUpdatedAt, updateBalance, purchases, addTransaction,
    saveState, supportsIncome, supportsMoneyMovements, savingsReserved, savingsTracker, contributeSavings, dismissSavingsMessage } = usePlan();
  const [kind, setKind] = useState<TransactionKind | "savings">("purchase");
  const isIncome = kind === "income";
  const isSavings = kind === "savings";
  const entryName = isSavings ? "Savings" : isIncome ? "Income" : "Purchase";
  const [addingSavings, setAddingSavings] = useState(false);
  const showEntry = !isSavings || savingsReserved === 0 || addingSavings;
  const [alreadyReflected, setAlreadyReflected] = useState(false);
  const [startingBalance, setStartingBalance] = useState("");
  const [settingBalance, setSettingBalance] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingConfirmation, setPendingConfirmation] = useState("");
  const saveStarted = useRef(false);
  const submitted = useRef(false);
  const now = new Date();
  const monthItems = purchases.filter((item) => {
    if ((item.kind ?? "purchase") !== "purchase") return false;
    const date = new Date(item.createdAt);
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  });
  const monthTotal = monthItems.reduce((sum, item) => sum + item.amount, 0);

  useEffect(() => {
    if (!pendingConfirmation) return;
    // Wait for this entry's save cycle, rather than the pre-submission saved state.
    if (saveState !== "saved") {
      saveStarted.current = true;
    } else if (saveStarted.current) {
      saveStarted.current = false;
      setPendingConfirmation("");
      setSettingBalance(false);
      setStartingBalance("");
      submitted.current = false;
      setAmount(""); setNote(""); setAlreadyReflected(false);
      if (isSavings) { dismissSavingsMessage(); setAddingSavings(false); }
      if (onSaved) onSaved(pendingConfirmation);
      else setNotice(pendingConfirmation);
    }
  }, [pendingConfirmation, saveState, onSaved, isSavings, dismissSavingsMessage]);

  function submitStartingBalance() {
    if (submitted.current || pendingConfirmation || saveState !== "saved" || balanceUpdatedAt) return;
    const value = Number(startingBalance);
    if (!startingBalance.trim() || !Number.isFinite(value) || Math.abs(value) > 1e12) {
      setError("Enter a valid balance.");
      return;
    }
    submitted.current = true;
    Keyboard.dismiss();
    setSettingBalance(true);
    setPendingConfirmation("Starting balance saved.");
    setError("");
    updateBalance(value);
  }

  function submit() {
    if (submitted.current || pendingConfirmation || saveState !== "saved" || !balanceUpdatedAt) return;
    if ((isIncome && !supportsIncome) || (isSavings && !supportsMoneyMovements)) return;
    const value = Number(amount);
    if (!amount.trim() || !Number.isFinite(value) || value < 0.01 || value > 1e12) {
      setError(`Enter a valid ${kind} amount of at least $0.01.`);
      return;
    }
    submitted.current = true;
    Keyboard.dismiss();
    try {
      if (isSavings) contributeSavings(value, alreadyReflected);
      else addTransaction(kind, value, note);
    }
    catch (cause) { submitted.current = false; setError(cause instanceof Error ? cause.message : "Unable to record activity."); return; }
    setNotice("");
    setPendingConfirmation(`${entryName} logged · ${formatCurrency(value)}`);
    setError("");
  }

  return <>
    {!compact && <SpendingRoom />}
    {!balanceUpdatedAt || settingBalance ? <View style={ui.card}>
      <Text style={ui.sectionTitle}>Start with your balance</Text>
      <Text style={ui.body}>Enter your spending-account balance, excluding money already in savings. Purchases and savings transfers subtract from it; income adds to it.</Text>
      <Text style={ui.label}>Starting balance</Text>
      <CurrencyInput accessibilityLabel="Starting balance" value={startingBalance} error={!!error}
        editable={!pendingConfirmation}
        onChangeText={(value) => { setStartingBalance(value); setError(""); }} />
      {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
      <AppButton title="Save starting balance" disabled={!!pendingConfirmation || saveState !== "saved"}
        onPress={submitStartingBalance} />
      <SaveStatus />
    </View> : <View style={ui.card}>
      <View style={styles.toggle}>
        {(["purchase", "income", "savings"] as const).map((value) => <View key={value} style={styles.toggleOption}>
          <AppButton compact title={value === "savings" ? "Savings" : value === "purchase" ? "Purchase" : "Income"}
            disabled={!!pendingConfirmation || saveState !== "saved"}
            selected={kind === value} variant={kind === value ? "primary" : "secondary"}
            onPress={() => {
              if (kind === value) return;
              Keyboard.dismiss();
              setKind(value);
              setAddingSavings(false);
              setAlreadyReflected(false);
              setAmount("");
              setNote("");
              setError("");
              setNotice("");
              submitted.current = false;
            }} />
        </View>)}
      </View>
      {!isSavings && savingsReserved > 0 && <AppButton
        title={`Savings · ${formatCurrency(savingsReserved)} to set aside →`} variant="secondary"
        disabled={!!pendingConfirmation || saveState !== "saved"} onPress={() => {
          Keyboard.dismiss(); setKind("savings"); setAddingSavings(false); setAmount(""); setNote(""); setError(""); setNotice(""); setAlreadyReflected(false);
        }} />}
      {isSavings && <>
        <View style={ui.row}>
          <Text style={ui.body}>Total saved</Text>
          <Text selectable style={[ui.money, { color: palette.savings, fontSize: 24 }]}>{formatCurrency(savingsTracker.current)}</Text>
        </View>
        <SavingsToSetAside embedded />
        {savingsReserved > 0 && !addingSavings && <AppButton title="Add other savings" variant="text"
          disabled={saveState !== "saved"} onPress={() => setAddingSavings(true)} />}
      </>}
      {showEntry && <>
      <Text accessibilityRole="header" style={ui.sectionTitle}>{isSavings ? "Add savings" : isIncome ? "Log income" : "Log a purchase"}</Text>
      {isSavings && <Text style={ui.body}>Record money you’ve moved to savings.</Text>}
      {isSavings && !supportsMoneyMovements && <Text accessibilityRole="alert" style={ui.error}>Savings logging is unavailable right now.</Text>}
      {isIncome && !supportsIncome && <Text accessibilityRole="alert" style={ui.error}>
        Income logging isn’t available yet. You can update your balance instead.
      </Text>}
      {isIncome && <Text style={ui.body}>Only log money you’ve received that isn’t already included in your balance.</Text>}
      <View>
        <Text style={ui.label}>Amount</Text>
        <CurrencyInput accessibilityLabel={`${entryName} amount`} value={amount} error={!!error}
          editable={!pendingConfirmation}
          onChangeText={(value) => { submitted.current = false; setAmount(value); setError(""); }} />
      </View>
      {!isSavings && <View>
        <Text style={ui.label}>{isIncome ? "Where from? (optional)" : "What was it? (optional)"}</Text>
        <TextInput accessibilityLabel={`${entryName} description (optional)`} value={note}
          editable={!pendingConfirmation}
          onChangeText={setNote} maxLength={120} placeholder={isIncome ? "Paycheck, tips, freelance…" : "Coffee, groceries, lunch…"}
          placeholderTextColor={palette.muted} style={ui.input} returnKeyType="done"
          onSubmitEditing={submit} />
      </View>}
      {isSavings && <>
        <AppButton title={alreadyReflected ? "✓ Already included in my balance" : "Already included in my balance"}
          variant="secondary" selected={alreadyReflected} disabled={!!pendingConfirmation}
          onPress={() => setAlreadyReflected(value => !value)} />
        <Text style={ui.body}>{alreadyReflected ? "Balance stays the same." : "Subtracts from your spending balance."}</Text>
      </>}
      {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
      <AppButton title={isSavings ? "Record savings" : isIncome ? "Add income" : "Add purchase"}
        disabled={!!pendingConfirmation || saveState !== "saved" || (isIncome && !supportsIncome) || (isSavings && !supportsMoneyMovements)} onPress={submit} />
      {!!notice && <Text accessibilityLiveRegion="polite" style={ui.body}>{notice}</Text>}
      </>}
      <SaveStatus />
    </View>}
    {!compact && <>
      <View style={styles.monthSummary}>
        <View style={styles.monthDescription}>
          <Text style={styles.monthLabel}>Spent this month</Text>
          <Text style={styles.caption}>Logged purchases · {now.toLocaleDateString(undefined, { month: "long" })}</Text>
        </View>
        <Text style={styles.monthTotal}>{formatCurrency(monthTotal)}</Text>
      </View>
    </>}
  </>;
}

const styles = StyleSheet.create({
  toggle: { flexDirection: "row", gap: 8 },
  toggleOption: { flex: 1 },
  monthSummary: { paddingHorizontal: 4, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 },
  monthDescription: { flexGrow: 1, gap: 4 },
  monthLabel: { color: palette.muted, fontSize: 14, fontWeight: "600" },
  monthTotal: { ...ui.money, fontSize: 24, flexShrink: 1 },
  caption: { color: palette.muted, fontSize: 13, lineHeight: 19 },
});
