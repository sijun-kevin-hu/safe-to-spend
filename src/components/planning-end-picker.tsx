import { AppButton } from "@/components/app-button";
import { CalendarDateField } from "@/components/calendar-date-field";
import { ui } from "@/constants/design";
import { toDateOnly } from "@/lib/format";
import { planningEndDate } from "@/lib/pay-period";
import { Text, View } from "react-native";

export function PlanningEndPicker({ value, onChange, disabled = false }: {
  value: string; onChange: (date: string) => void; disabled?: boolean;
}) {
  const today = toDateOnly(new Date());
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(0, 0, 0, 0);
  const [y, m, d] = value.split("-").map(Number);
  return <View style={{ gap: 12 }}>
    <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
      {(["fortnight", "month"] as const).map(preset => {
        const date = planningEndDate(preset, today);
        return <AppButton key={preset} title={preset === "fortnight" ? "Two weeks" : "One month"}
          variant={value === date ? "primary" : "secondary"} selected={value === date} disabled={disabled}
          onPress={() => onChange(date)} />;
      })}
    </View>
    <Text style={ui.label}>Plan through</Text>
    <CalendarDateField accessibilityLabel="Planning end date" placeholder="Choose an end date"
      minimumDate={tomorrow} disabled={disabled} value={value > today ? new Date(y, m - 1, d) : null}
      onChange={date => onChange(toDateOnly(date))} />
  </View>;
}
