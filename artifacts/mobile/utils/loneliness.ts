// UCLA-3 (Three-Item Loneliness Scale, Hughes et al. 2004) interpretation
// helpers. Each item is scored 1-3, sum 3-9. Published bands:
//   3-5: lower loneliness
//   6-7: moderate loneliness
//   8-9: higher loneliness
// We surface this as a calm, plain-language label — never a diagnosis.

export type LonelinessBand = "lower" | "moderate" | "higher";

export const UCLA3_QUARTER_DAYS = 90;
export const UCLA3_MIN_SCORE = 3;
export const UCLA3_MAX_SCORE = 9;

export const UCLA3_ITEMS: Array<{
  key: "q1Companionship" | "q2LeftOut" | "q3Isolated";
  prompt: string;
}> = [
  {
    key: "q1Companionship",
    prompt: "How often do you feel that you lack companionship?",
  },
  {
    key: "q2LeftOut",
    prompt: "How often do you feel left out?",
  },
  {
    key: "q3Isolated",
    prompt: "How often do you feel isolated from others?",
  },
];

// Three-step Likert wording per UCLA-3 instrument.
export const UCLA3_OPTIONS: Array<{ value: 1 | 2 | 3; label: string }> = [
  { value: 1, label: "Hardly ever" },
  { value: 2, label: "Some of the time" },
  { value: 3, label: "Often" },
];

export function bandFor(score: number): LonelinessBand {
  if (score <= 5) return "lower";
  if (score <= 7) return "moderate";
  return "higher";
}

export function bandLabel(band: LonelinessBand): string {
  switch (band) {
    case "lower":
      return "lower loneliness";
    case "moderate":
      return "moderate loneliness";
    case "higher":
      return "higher loneliness";
  }
}

// Days since the most recent check-in. Returns null if there isn't one.
export function daysSinceLastCheckin(
  checkins: Array<{ createdAt: string }>,
): number | null {
  if (!checkins.length) return null;
  // Server returns newest-first; defensively pick the max anyway so the order
  // of inputs can't make us appear "fresher" than reality.
  const newest = checkins.reduce((acc, c) =>
    new Date(c.createdAt).getTime() > new Date(acc.createdAt).getTime()
      ? c
      : acc,
  );
  const ms = Date.now() - new Date(newest.createdAt).getTime();
  return Math.floor(ms / (1000 * 60 * 60 * 24));
}

// Should the quiet quarterly home-view card appear?
//
// Suppress when:
// - The user disabled prompting entirely.
// - The user snoozed and the snooze window hasn't expired.
// - There's a recent check-in (< 90 days old).
//
// Always show when the user has never taken one (baseline matters most then).
export function shouldShowQuarterlyPrompt(args: {
  promptDisabled: boolean | null | undefined;
  snoozedUntil: string | null | undefined;
  lastCheckinAt: string | null | undefined;
}): boolean {
  if (args.promptDisabled) return false;
  if (args.snoozedUntil) {
    const until = new Date(args.snoozedUntil).getTime();
    if (!Number.isNaN(until) && until > Date.now()) return false;
  }
  if (!args.lastCheckinAt) return true;
  const age =
    (Date.now() - new Date(args.lastCheckinAt).getTime()) /
    (1000 * 60 * 60 * 24);
  return age >= UCLA3_QUARTER_DAYS;
}
