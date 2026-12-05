import { AppButton } from "@/components/app-button";
import { PlanReviewSheet } from "@/components/home/plan-review-sheet";
import { palette, ui } from "@/constants/design";
import { usePlan } from "@/context/plan-context";
import { formatBillDate, formatCurrency } from "@/lib/format";
import { useId, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

export function SpendingRoom() {
  const [reviewOpen, setReviewOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [focused, setFocused] = useState(false);
  const detailsId = `spending-calculation-${useId()}`;
  const { balance, balanceUpdatedAt, billItems, savingsReserved, validationError } = usePlan();
  const { billsReserved: billsTotal, periodEnd: endDate, payPeriod, reviewDue } = usePlan();
  const available = balanceUpdatedAt && !validationError && !reviewDue
    ? Number(balance) - billsTotal - savingsReserved : null;
  const overBudget = available !== null && available < 0;
  let message = "Update your current balance to get started.";
  if (validationError) message = "Check your savings setting in Plan to see your spending room.";
  else if (reviewDue) message = "Confirm your balance and choose a new end date.";
  else if (available !== null) message = overBudget
    ? "Your listed bills and savings exceed your current balance."
    : billItems.length > 0 && savingsReserved > 0
      ? "After your listed bills and savings are set aside."
      : "Based on what you entered. Add bills and savings in Plan for a fuller picture.";

  return <><View style={[styles.card, overBudget && styles.warning]} accessibilityLiveRegion="polite">
    <Text accessibilityRole="header" style={styles.label}>Safe to spend</Text>
    <Text style={[styles.amount, overBudget && styles.negative]}>
      {available === null ? "—" : formatCurrency(available)}
    </Text>
    {endDate && <Text style={ui.body}>{payPeriod?.frequency === "irregular"
      ? `Planned through ${formatBillDate(endDate)}` : `Until ${formatBillDate(endDate)} · next payday`}</Text>}
    <Text style={ui.body}>{message}</Text>
    {reviewDue && <AppButton title="Review your plan" variant="secondary" onPress={() => setReviewOpen(true)} />}
    {available !== null && <View style={styles.calculation}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded}
        accessibilityLabel="How is this calculated?" aria-controls={expanded ? detailsId : undefined}
        onPress={() => setExpanded(value => !value)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={({ pressed }) => [styles.disclosure, focused && styles.focused, pressed && styles.pressed]}>
        <Text style={styles.disclosureLabel}>How is this calculated?</Text>
        <Text accessible={false} style={styles.disclosureSymbol}>{expanded ? "−" : "+"}</Text>
      </Pressable>
      {expanded && <View nativeID={detailsId} style={styles.details}>
        <View style={styles.row}>
          <Text style={ui.body}>Current balance</Text>
          <Text selectable style={ui.money}>{formatCurrency(Number(balance))}</Text>
        </View>
        <View style={styles.row}>
          <Text style={ui.body}>Upcoming bills</Text>
          <Text selectable style={ui.money}>− {formatCurrency(billsTotal)}</Text>
        </View>
        <View style={styles.row}>
          <Text style={ui.body}>Savings reserve</Text>
          <Text selectable style={ui.money}>− {formatCurrency(savingsReserved)}</Text>
        </View>
        <View style={[styles.row, styles.result]}>
          <Text style={styles.resultLabel}>Safe to spend</Text>
          <Text selectable style={[ui.money, overBudget && styles.negative]}>{formatCurrency(available)}</Text>
        </View>
        {endDate && <Text style={styles.caption}>{payPeriod?.frequency === "irregular"
          ? "Bills include overdue payments and repeats through your end date."
          : "Bills include overdue payments and repeats before payday."}</Text>}
      </View>}
    </View>}
  </View>
    {reviewOpen && <PlanReviewSheet onClose={() => setReviewOpen(false)} />}
  </>;
}

const styles = StyleSheet.create({
  card: { padding: 24, borderRadius: 20, backgroundColor: palette.soft, gap: 8 },
  warning: { backgroundColor: palette.dangerSoft },
  label: { color: palette.text, fontSize: 16, fontWeight: "600" },
  amount: { color: palette.text, fontSize: 48, fontWeight: "700", fontVariant: ["tabular-nums"], flexShrink: 1 },
  negative: { color: palette.danger },
  calculation: { borderTopWidth: 1, borderTopColor: palette.border, marginTop: 8, paddingTop: 4 },
  disclosure: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12,
    borderWidth: 2, borderColor: "transparent", borderRadius: 8, paddingVertical: 10, paddingHorizontal: 2 },
  focused: { borderColor: palette.accent },
  pressed: { opacity: 0.6 },
  disclosureLabel: { color: palette.accent, fontSize: 15, lineHeight: 22, fontWeight: "600", flex: 1 },
  disclosureSymbol: { color: palette.accent, fontSize: 20, fontWeight: "600" },
  details: { gap: 12, paddingTop: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  result: { borderTopWidth: 1, borderTopColor: palette.border, paddingTop: 12 },
  resultLabel: { color: palette.text, fontSize: 15, fontWeight: "600" },
  caption: { color: palette.muted, fontSize: 13, lineHeight: 19 },
});
