import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { toDateOnly } from "@/lib/format";

/** Refresh calendar-based calculations at midnight and when the app reopens. */
export function useToday() {
  const [today, setToday] = useState(() => toDateOnly(new Date()));

  useEffect(() => {
    const refresh = () => setToday(toDateOnly(new Date()));
    const timer = setInterval(refresh, 30000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);

  return today;
}
