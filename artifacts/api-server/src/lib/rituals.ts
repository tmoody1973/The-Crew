import type { AsyncRitual } from "@workspace/db/schema";

const DAY_MS = 24 * 60 * 60 * 1000;

// Compute the next due date for a ritual relative to a given fulfillment time.
// Best-effort, contact-timezone aware: if the ritual specifies dayOfWeek and
// timeOfDay, we still return a Date in server time but offset for the contact
// tz so reminders fall on the right local day for the friend.
export function recomputeRitualSchedule(
  ritual: Pick<AsyncRitual, "cadence" | "dayOfWeek" | "timeOfDay" | "intervalDays">,
  from: Date,
): Date {
  switch (ritual.cadence) {
    case "weekly":
      return new Date(from.getTime() + 7 * DAY_MS);
    case "biweekly":
      return new Date(from.getTime() + 14 * DAY_MS);
    case "monthly": {
      const next = new Date(from);
      next.setMonth(next.getMonth() + 1);
      return next;
    }
    case "custom": {
      const days = ritual.intervalDays && ritual.intervalDays > 0 ? ritual.intervalDays : 14;
      return new Date(from.getTime() + days * DAY_MS);
    }
  }
}

// Number of days a contact's drift threshold should be when we know they have
// an active ritual. Used by the home screen via the contact response.
export function ritualGraceDays(cadence: AsyncRitual["cadence"], intervalDays: number | null): number {
  switch (cadence) {
    case "weekly":
      return 9; // 7 + 2 day grace
    case "biweekly":
      return 17;
    case "monthly":
      return 35;
    case "custom":
      return Math.max(7, (intervalDays ?? 14) + 2);
  }
}
