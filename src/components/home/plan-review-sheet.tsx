import { AppButton } from "@/components/app-button";
import { CurrencyInput } from "@/components/currency-input";
import { PlanningEndPicker } from "@/components/planning-end-picker";
import { SaveStatus } from "@/components/plan/save-status";
import { palette, ui } from "@/constants/design";
import { usePlan } from "@/context/plan-context";
import { toDateOnly } from "@/lib/format";
import { planningEndDate, planReviewError } from "@/lib/pay-period";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export function PlanReviewSheet({ onClose }: { onClose: () => void }) {
  const { balance, reviewPlan, saveState } = usePlan();
  const [draft, setDraft] = useState(balance);
  const [endDate, setEndDate] = useState(() => planningEndDate("month", toDateOnly(new Date())));
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const started = useRef(false);
  const submitted = useRef(false);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!pending) return;
    if (saveState !== "saved") started.current = true;
    else if (started.current) onClose();
  }, [pending, saveState, onClose]);

  function close() {
    if (pending || submitted.current) return;
    Keyboard.dismiss(); onClose();
  }
  function submit() {
    if (submitted.current || saveState !== "saved") return;
    const message = planReviewError(draft, endDate, toDateOnly(new Date()));
    if (message) { setError(message); return; }
    try {
      submitted.current = true;
      reviewPlan(Number(draft), endDate);
      setPending(true); setError(""); Keyboard.dismiss();
    } catch (e) {
      submitted.current = false;
      setError(e instanceof Error ? e.message : "Unable to update your plan.");
    }
  }

  return <Modal transparent animationType="slide" visible onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
    <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Pressable accessible={false} onPress={close} style={styles.backdrop} />
      <View accessibilityViewIsModal role="dialog" aria-label="Review your plan" style={styles.sheet}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[ui.sectionTitle, { flex: 1 }]}>Does your plan still look right?</Text>
          <AppButton title="Close" variant="text" disabled={pending} onPress={close} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 24) }]}>
          <Text style={ui.label}>Confirm your balance</Text>
          <CurrencyInput accessibilityLabel="Review balance" value={draft} editable={!pending} error={!!error}
            onChangeText={value => { setDraft(value); setError(""); }} />
          <Text style={ui.label}>How long should this money last?</Text>
          <PlanningEndPicker value={endDate} disabled={pending} onChange={value => { setEndDate(value); setError(""); }} />
          {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
          <AppButton title="Save and return Home" disabled={pending || saveState !== "saved"} onPress={submit} />
          <AppButton title="Edit bills or savings" variant="text" disabled={pending} onPress={() => {
            close(); router.push("/plan");
          }} />
          {(pending || saveState !== "saved") && <SaveStatus />}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end" },
  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "rgba(0, 0, 0, 0.35)" },
  sheet: { height: "85%", width: "100%", maxWidth: 560, alignSelf: "center", backgroundColor: palette.background,
    borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden" },
  header: { flexDirection: "row", alignItems: "center", gap: 8, padding: 20, borderBottomWidth: 1, borderBottomColor: palette.border },
  content: { padding: 20, gap: 16 },
});
