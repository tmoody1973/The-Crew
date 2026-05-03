import type { ContactSummary } from "@/components/ContactCard";
import type { AsyncRitual } from "@workspace/api-client-react";

// Single source of truth for drift threshold computation across the home,
// drift screen, and any other surfaces. Keeping these here means tier
// baselines, locality scaling, and ritual cadence behavior stay consistent
// no matter which screen renders the verdict.

export const TIER_THRESHOLDS: Record<string, number> = {
  inner_5: 21,
  sympathy_15: 45,
  affinity_50: 90,
  unranked: 180,
};

// Days of grace for active rituals — softer drift alarm when there's a
// declared rhythm. Mirrors `ritualGraceDays` on the server.
export const RITUAL_GRACE: Record<string, number> = {
  weekly: 9,
  biweekly: 17,
  monthly: 35,
};

// When a contact has an active ritual, the ritual's grace days ARE the
// drift threshold (cadence is the primary signal). Otherwise, fall back to
// the tier baseline scaled ×2 for diaspora contacts (long-distance
// friendships move slower than weekly coffees).
export function effectiveThreshold(
  c: ContactSummary & { locality?: string },
  rituals: AsyncRitual[] | null | undefined,
): number {
  const r = rituals?.find((x) => x.contactId === c.id && x.active);
  if (r) {
    return RITUAL_GRACE[r.cadence] ?? Math.max(7, (r.intervalDays ?? 14) + 2);
  }
  const base = TIER_THRESHOLDS[c.tier] ?? 90;
  return c.locality === "diaspora" ? base * 2 : base;
}

export function isDriftingFor(
  c: ContactSummary,
  rituals: AsyncRitual[] | null | undefined,
): boolean {
  if (c.daysSinceLastHang == null) return false;
  return c.daysSinceLastHang > effectiveThreshold(c, rituals);
}
