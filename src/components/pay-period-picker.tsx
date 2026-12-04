import { usePlan } from "@/context/plan-context";
import { AppButton } from "./app-button";
import { CalendarDateField } from "./calendar-date-field";
import { ui } from "@/constants/design";
import { formatBillDate, toDateOnly } from "@/lib/format";
import { payFrequencies, periodEnd, type PayPeriod } from "@/lib/pay-period";
import { Text, View } from "react-native";

export function defaultPayPeriod(): PayPeriod {
  const next = new Date(); next.setDate(next.getDate() + 14);
  return { frequency: "biweekly", nextPayday: toDateOnly(next) };
}
type PayPeriodPickerProps = { value: PayPeriod; onChange: (value: PayPeriod) => void };

export function PayFrequencyPicker({ value, onChange }: PayPeriodPickerProps) {
  return <View style={{ gap: 12 }}>
    {payFrequencies.map(f => <AppButton key={f.value} title={f.label}
      selected={value.frequency === f.value} variant={value.frequency === f.value ? "primary" : "secondary"}
      onPress={() => onChange({ ...value, frequency: f.value })} />)}
  </View>;
}

export function PaydayPicker({ value, onChange }: PayPeriodPickerProps) {
  const nextPayday = periodEnd(value, toDateOnly(new Date()));
  const [y, m, d] = nextPayday.split("-").map(Number);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);
  return <View style={{ gap: 12 }}>
    {value.frequency === "semimonthly" ? <>
      <Text style={ui.body}>Your paydays are the 1st and 15th.</Text>
      <Text style={ui.label}>Next payday</Text>
      <Text style={ui.money}>{formatBillDate(nextPayday)}</Text>
    </> : <>
      <Text style={ui.label}>Next payday</Text>
      <CalendarDateField value={new Date(y, m - 1, d)} minimumDate={tomorrow}
        accessibilityLabel="Next payday" placeholder="Choose next payday"
        onChange={date => onChange({ ...value, nextPayday: toDateOnly(date) })} />
    </>}
  </View>;
}

export function PayPeriodPicker({ value, onChange }: PayPeriodPickerProps) {
  return <View style={{ gap: 12 }}>
    <Text accessibilityRole="header" style={ui.sectionTitle}>Pay period</Text>
    <Text style={ui.body}>How often do you get paid?</Text>
    <PayFrequencyPicker value={value} onChange={onChange} />
    <PaydayPicker value={value} onChange={onChange} />
    <Text style={ui.body}>We’ll set aside bills due before your next payday.</Text>
  </View>;
}
export function PayPeriodSettings() {
  const { payPeriod, setPayPeriod, supportsPayPeriod } = usePlan();
  return supportsPayPeriod ? <PayPeriodPicker value={payPeriod ?? defaultPayPeriod()} onChange={setPayPeriod} />
    : <Text style={ui.body}>Pay period settings need an updated API.</Text>;
}
