import * as Notifications from "expo-notifications";
import { useEffect } from "react";
import { AppState } from "react-native";

// Allocation tasks are retired. Remove alerts scheduled by earlier app versions.
export function useRetireSavingsReminders(userId: string) {
  useEffect(() => {
    const cancel = () => {
      void Notifications.cancelScheduledNotificationAsync(`savings-reminder-${userId}`).catch(() => {
        // Retry on the next foreground event if the OS was temporarily unavailable.
      });
    };
    cancel();
    const listener = AppState.addEventListener("change", state => { if (state === "active") cancel(); });
    return () => { listener.remove(); cancel(); };
  }, [userId]);
}
