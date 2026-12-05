import type { Bill } from "../types/bill";

// Native local notifications are unavailable in the browser.
export function useBillReminders(_userId: string, _bills: Bill[], _day: string) {
  return { available: false, enabled: false, busy: false, error: "", needsSettings: false,
    toggle: async () => {}, retry: () => {}, openSettings: async () => {} };
}
