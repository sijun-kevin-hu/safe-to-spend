import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import { createBillReminderQueue, planBillReminders } from "./bill-reminder-plan";
import type { Bill } from "../types/bill";

Notifications.setNotificationHandler({ handleNotification: async () => ({
  shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false,
}) });

const queue = createBillReminderQueue({
  list: Notifications.getAllScheduledNotificationsAsync,
  cancel: Notifications.cancelScheduledNotificationAsync,
  schedule: ({ identifier, userId, date, body, signature }) => Notifications.scheduleNotificationAsync({
    identifier,
    content: { title: "Bills to check", body, sound: false,
      data: { type: "bill_reminder", userId, signature } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: "bills", delivery: "bestEffort" },
  }),
});

function allowed(permission: Notifications.NotificationPermissionsStatus) {
  return permission.ios ? [Notifications.IosAuthorizationStatus.AUTHORIZED,
    Notifications.IosAuthorizationStatus.PROVISIONAL, Notifications.IosAuthorizationStatus.EPHEMERAL]
    .includes(permission.ios.status) : permission.granted;
}
async function channel() {
  if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("bills", {
    name: "Bill reminders", importance: Notifications.AndroidImportance.DEFAULT, sound: null,
  });
}

export function useBillReminders(userId: string, bills: Bill[], day: string) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const [needsSettings, setNeedsSettings] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const changing = useRef(false);
  const mounted = useRef(true);
  const key = `bill-reminders:${userId}`;
  const snapshot = JSON.stringify(bills);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    AsyncStorage.getItem(key).then(value => { if (active) setEnabled(value === "true"); })
      .catch(() => { if (active) setError("Unable to load bill reminders. Try turning them on again."); })
      .finally(() => { if (active) setReady(true); });
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") setRefresh(value => value + 1);
    });
    return () => {
      active = false; mounted.current = false; listener.remove();
      void queue.clear(userId).catch(() => {});
    };
  }, [key, userId]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    setSyncing(true);
    async function sync() {
      if (!enabled) { await queue.sync(userId, [], () => active); return; }
      await channel();
      const permission = await Notifications.getPermissionsAsync();
      if (!active) return;
      if (!allowed(permission)) {
        await queue.sync(userId, [], () => active);
        if (!active) return;
        setEnabled(false); setNeedsSettings(true);
        setError("Allow notifications in your phone’s settings to get bill reminders.");
        await AsyncStorage.setItem(key, "false");
        return;
      }
      setNeedsSettings(false); setError("");
      await queue.sync(userId, planBillReminders(JSON.parse(snapshot)), () => active);
    }
    void sync().catch(() => {
      if (active) setError("Bill reminders couldn’t be updated. Try again.");
    }).finally(() => { if (active) setSyncing(false); });
    return () => { active = false; };
  }, [userId, key, ready, enabled, snapshot, day, refresh]);

  useEffect(() => {
    function open(response: Notifications.NotificationResponse) {
      const data = response.notification.request.content.data;
      if (data?.type !== "bill_reminder" || data.userId !== userId) return;
      router.push({ pathname: "/plan", params: { section: "bills" } });
      void Notifications.clearLastNotificationResponseAsync().catch(() => {});
    }
    const listener = Notifications.addNotificationResponseReceivedListener(open);
    const previous = Notifications.getLastNotificationResponse();
    if (previous) open(previous);
    return () => listener.remove();
  }, [userId, router]);

  async function toggle() {
    if (changing.current || !ready || syncing) return;
    changing.current = true; setBusy(true); setError("");
    try {
      const next = !enabled;
      if (next) {
        await channel();
        let permission = await Notifications.getPermissionsAsync();
        if (!allowed(permission)) permission = await Notifications.requestPermissionsAsync();
        if (!mounted.current) return;
        if (!allowed(permission)) {
          setNeedsSettings(true);
          setError("Allow notifications in your phone’s settings to get bill reminders.");
          return;
        }
      }
      await AsyncStorage.setItem(key, String(next));
      if (mounted.current) { setNeedsSettings(false); setEnabled(next); }
    } catch { if (mounted.current) setError("Unable to change bill reminders. Try again."); }
    finally { changing.current = false; if (mounted.current) setBusy(false); }
  }
  async function openSettings() {
    try { await Linking.openSettings(); }
    catch { if (mounted.current) setError("Open your phone’s settings to allow notifications."); }
  }
  return { available: true, enabled, busy: busy || syncing || !ready, error, needsSettings,
    toggle, retry: () => setRefresh(value => value + 1), openSettings };
}
