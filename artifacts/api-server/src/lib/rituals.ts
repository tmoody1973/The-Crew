import type { AsyncRitual } from "@workspace/db/schema";

const DAY_MS = 24 * 60 * 60 * 1000;

// Parse "HH:MM" → {h,m}; returns 09:00 on garbage input.
function parseTimeOfDay(t: string | null | undefined): { h: number; m: number } {
  if (!t) return { h: 9, m: 0 };
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return { h: 9, m: 0 };
  return { h: Math.min(23, Math.max(0, parseInt(m[1]))), m: Math.min(59, Math.max(0, parseInt(m[2]))) };
}

// Returns the UTC offset (in minutes) for the given IANA tz at the given UTC
// instant. Uses the Intl `formatToParts` trick — works without an external
// timezone library. Returns 0 on any failure (treated as UTC).
function tzOffsetMinutes(tz: string | null | undefined, at: Date): number {
  if (!tz) return 0;
  try {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const parts = dtf.formatToParts(at).reduce<Record<string, string>>((acc, p) => {
      if (p.type !== "literal") acc[p.type] = p.value;
      return acc;
    }, {});
    const asUTC = Date.UTC(
      parseInt(parts.year),
      parseInt(parts.month) - 1,
      parseInt(parts.day),
      parseInt(parts.hour) % 24,
      parseInt(parts.minute),
      parseInt(parts.second),
    );
    return Math.round((asUTC - at.getTime()) / 60000);
  } catch {
    return 0;
  }
}

// Anchor a UTC `Date` so that, when rendered in `tz`, the local clock reads
// `h:m` on whatever local calendar day the input lands on.
function anchorAtLocalTime(utcDate: Date, tz: string | null | undefined, h: number, m: number): Date {
  const offMin = tzOffsetMinutes(tz, utcDate);
  // Local midnight (in tz) for the day utcDate falls on:
  const localNoonGuess = new Date(utcDate.getTime());
  localNoonGuess.setUTCHours(12 - Math.trunc(offMin / 60), -offMin % 60, 0, 0);
  // Now build the wall-clock time h:m on that same local day:
  const start = new Date(localNoonGuess.getTime());
  start.setUTCHours(h - Math.trunc(offMin / 60), m - (offMin % 60), 0, 0);
  return start;
}

// Compute the next due date for a ritual relative to a given fulfillment
// time. For weekly/biweekly with `dayOfWeek` and `timeOfDay` set, the next
// due date is the next occurrence of that local-day-of-week at the contact's
// local clock time (best-effort tz-aware). Monthly slides one month forward.
// Custom uses intervalDays.
export function recomputeRitualSchedule(
  ritual: Pick<AsyncRitual, "cadence" | "dayOfWeek" | "timeOfDay" | "intervalDays"> & {
    timezone?: string | null;
  },
  from: Date,
): Date {
  const tz = ritual.timezone ?? null;
  const { h, m } = parseTimeOfDay(ritual.timeOfDay);

  switch (ritual.cadence) {
    case "weekly":
    case "biweekly": {
      const stride = ritual.cadence === "weekly" ? 7 : 14;
      // If dayOfWeek not specified, just slide forward by stride days at h:m.
      const baseTarget = new Date(from.getTime() + stride * DAY_MS);
      if (ritual.dayOfWeek == null) return anchorAtLocalTime(baseTarget, tz, h, m);
      // Otherwise advance day by day until we land on the requested local DOW
      // (in tz). Skip ahead `stride - 1` days so weekly rituals fire next
      // week, not later this week.
      const dowNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      const fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz ?? "UTC", weekday: "short" });
      for (let i = stride - 1; i <= stride + 7; i++) {
        const probe = new Date(from.getTime() + i * DAY_MS);
        const localDow = dowNames.indexOf(fmt.format(probe));
        if (localDow === ritual.dayOfWeek) {
          return anchorAtLocalTime(probe, tz, h, m);
        }
      }
      return anchorAtLocalTime(baseTarget, tz, h, m);
    }
    case "monthly": {
      const next = new Date(from);
      next.setMonth(next.getMonth() + 1);
      return anchorAtLocalTime(next, tz, h, m);
    }
    case "custom": {
      const days = ritual.intervalDays && ritual.intervalDays > 0 ? ritual.intervalDays : 14;
      return anchorAtLocalTime(new Date(from.getTime() + days * DAY_MS), tz, h, m);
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
