import { SavingsToSetAside } from "@/components/home/savings-to-set-aside";
import { SpendingRoom } from "@/components/home/spending-room";
import { PurchaseHome } from "@/components/home/purchase-home";
import { ActivitySheet } from "@/components/home/activity-sheet";
import { Snackbar } from "@/components/snackbar";
import { SaveStatus } from "@/components/plan/save-status";
import { AppButton } from "@/components/app-button";
import { CurrencyInput } from "@/components/currency-input";
import { Screen } from "@/components/screen";
import { palette, ui } from "@/constants/design";
import { usePlan } from "@/context/plan-context";
import { formatCurrency } from "@/lib/format";
import { useCallback, useRef, useState } from "react";
import { Keyboard, StyleSheet, Text, View } from "react-native";

export default function HomeScreen() {
  const { trackingPreference } = usePlan();
  return trackingPreference === "balance" ? <BalanceHome /> : <PurchaseHome />;
}

function BalanceHome() {
  const { balance, balanceUpdatedAt, updateBalance,
    purchases, saveState, savingsMessage, dismissSavingsMessage } = usePlan();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activityOpen, setActivityOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<{ id: number; message: string } | null>(null);
  const dismissConfirmation = useCallback(() => setConfirmation(null), []);
  const submitted = useRef(false);
  const { billsReserved: billsTotal } = usePlan();

  function submit() {
    if (submitted.current || saveState !== "saved") return;
    const amount = Number(draft);
    if (!draft.trim() || !Number.isFinite(amount) || Math.abs(amount) > 1e12) {
      setError("Enter a valid balance.");
      return;
    }
    submitted.current = true;
    Keyboard.dismiss();
    updateBalance(amount);
    setNotice("Balance updated. Past purchases and income won’t be applied again.");
    setDraft("");
    setError("");
  }

  return <><Screen>
    <SpendingRoom />

    <View style={ui.card}>
      <Text accessibilityRole="header" style={ui.sectionTitle}>Your balance</Text>
      <Text style={styles.balance}>{formatCurrency(Number(balance))}</Text>
      <Text style={ui.body}>{balanceUpdatedAt
        ? `Balance last checked: ${formatTimestamp(balanceUpdatedAt)}`
        : "Confirm your current balance before logging purchases or income."}</Text>
      {purchases[0] && <Text style={styles.caption}>Last activity logged: {formatTimestamp(purchases[0].createdAt)}</Text>}
      <SavingsToSetAside embedded />
      <View style={styles.entry}>
        <Text accessibilityRole="header" style={ui.sectionTitle}>Balance check-in</Text>
        <Text style={ui.body}>Enter your spending-account balance, excluding money already in savings. No need to log purchases or income already included.</Text>
        <Text style={ui.label}>Current balance</Text>
        <CurrencyInput accessibilityLabel="Current balance" value={draft} error={!!error}
          onChangeText={(value) => { submitted.current = false; setDraft(value); setError(""); }} />
        {balanceUpdatedAt && <Text style={styles.caption}>Include your latest purchases and income. This replaces the balance above.</Text>}
        {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
        <AppButton title="Update balance" disabled={saveState !== "saved"} onPress={submit} />
        <AppButton title="Log activity"
          variant="text" onPress={() => {
            Keyboard.dismiss();
            dismissConfirmation();
            setActivityOpen(true);
          }} />
      </View>
      {!!notice && <Text accessibilityLiveRegion="polite" style={ui.body}>{notice}</Text>}
      <SaveStatus />
    </View>

    <View style={ui.card}>
      <Text accessibilityRole="header" style={ui.sectionTitle}>Upcoming bills</Text>
      <View style={ui.row}>
        <Text style={ui.body}>Upcoming bills</Text>
        <Text style={ui.money}>{formatCurrency(billsTotal)}</Text>
      </View>
      <Text style={styles.caption}>Manage these amounts in Plan.</Text>
    </View>
  </Screen>
    {activityOpen && <ActivitySheet onClose={() => setActivityOpen(false)}
      onLogged={(message) => setConfirmation({ id: Date.now(), message })} />}
    {!!savingsMessage && <Snackbar message={savingsMessage} onDismiss={dismissSavingsMessage} />}
    {confirmation && <Snackbar key={confirmation.id} message={confirmation.message} onDismiss={dismissConfirmation} />}
  </>;
}

function formatTimestamp(value: string) {
  return new Date(value).toLocaleString(undefined, {
    month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
  });
}

const styles = StyleSheet.create({
  balance: { ...ui.money, fontSize: 24 },
  entry: { gap: 12, borderTopWidth: 1, borderTopColor: palette.border, paddingTop: 20 },
  caption: { color: palette.muted, fontSize: 13, lineHeight: 19 },
});
