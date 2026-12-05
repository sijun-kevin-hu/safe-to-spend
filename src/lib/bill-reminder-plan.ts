import { nextBillDate } from "./bills";
import { toDateOnly } from "./format";
import type { Bill } from "../types/bill";

export const BILL_REMINDER_PREFIX = "bill-reminder:";
export const MAX_BILL_REMINDERS = 48;
export type BillReminder = { day: string; date: Date; body: string; signature: string };

// Group bills by local calendar day. Calendar arithmetic keeps 9 AM at 9 AM across DST.
export function planBillReminders(bills: Bill[], now = new Date()): BillReminder[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(today); end.setDate(end.getDate() + 365);
  const lastDueDate = toDateOnly(end);
  const due = new Map<string, Set<string>>();
  function add(date: string, id: string) {
    if (date < toDateOnly(today) || date > lastDueDate) return;
    if (!due.has(date)) due.set(date, new Set());
    due.get(date)!.add(id);
  }
  for (const bill of bills) {
    add(bill.dueDate, bill.id);
    if (!bill.recurrence) continue;
    const repeat = bill.recurrence;
    let date = repeat.nextDueDate;
    while (date <= lastDueDate) {
      add(date, bill.id);
      date = nextBillDate(date, repeat.frequency, repeat.anchorDate);
    }
  }
  const result: BillReminder[] = [];
  for (let offset = 0; offset < 365 && result.length < MAX_BILL_REMINDERS; offset++) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset, 9);
    if (date <= now) continue;
    const day = toDateOnly(date);
    const tomorrow = new Date(date); tomorrow.setDate(tomorrow.getDate() + 1);
    const dueToday = due.get(day)?.size ?? 0;
    const dueTomorrow = due.get(toDateOnly(tomorrow))?.size ?? 0;
    if (!dueToday && !dueTomorrow) continue;
    const parts = [
      dueToday ? `${dueToday} ${dueToday === 1 ? "bill" : "bills"} due today` : "",
      dueTomorrow ? `${dueTomorrow} ${dueTomorrow === 1 ? "bill" : "bills"} due tomorrow` : "",
    ].filter(Boolean);
    result.push({ day, date,
      body: `${parts.join(". ")}. Paid already? Mark paid in Plan.`,
      signature: `${date.getTime()}:${dueToday}:${dueTomorrow}` });
  }
  return result;
}

export type ScheduledReminder = { identifier: string; content: { data?: Record<string, unknown> } };
export type BillReminderRequest = BillReminder & { identifier: string; userId: string };
export type BillReminderPort = {
  list: () => Promise<ScheduledReminder[]>;
  cancel: (identifier: string) => Promise<void>;
  schedule: (request: BillReminderRequest) => Promise<unknown>;
};

// Serialize across mounts/accounts so sign-out cleanup cannot erase a new account's schedule.
export function createBillReminderQueue(port: BillReminderPort) {
  let tail: Promise<unknown> = Promise.resolve();
  function run(work: () => Promise<void>) {
    const result = tail.then(work);
    tail = result.catch(() => {});
    return result;
  }
  return {
    sync(userId: string, reminders: BillReminder[], current: () => boolean) {
      return run(async () => {
        const scheduled = await port.list();
        if (!current()) return;
        // Leave room for savings reminders and other app notifications.
        const otherCount = scheduled.filter(item => !item.identifier.startsWith(BILL_REMINDER_PREFIX)).length;
        const wanted = new Map(reminders.slice(0, Math.max(0, 60 - otherCount)).map(item => {
          const identifier = `${BILL_REMINDER_PREFIX}${userId}:${item.day}`;
          return [identifier, { ...item, identifier, userId }];
        }));
        for (const item of scheduled) {
          if (!current()) return;
          if (!item.identifier.startsWith(BILL_REMINDER_PREFIX)) continue;
          const target = wanted.get(item.identifier);
          if (target && item.content.data?.signature === target.signature) wanted.delete(item.identifier);
          else await port.cancel(item.identifier);
        }
        for (const item of wanted.values()) {
          if (!current()) return;
          await port.schedule(item);
          if (!current()) { await port.cancel(item.identifier); return; }
        }
      });
    },
    clear(userId: string) {
      return run(async () => {
        const scheduled = await port.list();
        for (const item of scheduled) {
          if (item.identifier.startsWith(`${BILL_REMINDER_PREFIX}${userId}:`)) await port.cancel(item.identifier);
        }
      });
    },
  };
}
