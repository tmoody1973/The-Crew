import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { lonelinessCheckins, users } from "@workspace/db/schema";
import { eq, desc } from "drizzle-orm";
import { requireAuth, getUserId } from "../lib/auth";

// UCLA-3 self-measurement endpoints. Deliberately tiny: list, create, and
// the prompt-preference toggles. We never expose anyone else's data, never
// aggregate across users, and never derive a "streak". The point is a quiet
// trend the user can look back on.
const router: IRouter = Router();

function isValidItem(v: unknown): v is 1 | 2 | 3 {
  return v === 1 || v === 2 || v === 3;
}

router.get("/loneliness-checkins", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const rows = await db
    .select()
    .from(lonelinessCheckins)
    .where(eq(lonelinessCheckins.userId, userId))
    .orderBy(desc(lonelinessCheckins.createdAt));
  res.json(rows);
});

router.post("/loneliness-checkins", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { q1Companionship, q2LeftOut, q3Isolated } = req.body as {
    q1Companionship?: number;
    q2LeftOut?: number;
    q3Isolated?: number;
  };
  if (
    !isValidItem(q1Companionship) ||
    !isValidItem(q2LeftOut) ||
    !isValidItem(q3Isolated)
  ) {
    res.status(400).json({
      error:
        "q1Companionship, q2LeftOut, q3Isolated each required and must be 1, 2, or 3",
    });
    return;
  }
  const score = q1Companionship + q2LeftOut + q3Isolated;
  const [created] = await db
    .insert(lonelinessCheckins)
    .values({ userId, q1Companionship, q2LeftOut, q3Isolated, score })
    .returning();
  // Submitting clears any active snooze — the next quarterly cycle restarts
  // from this submission. Disabled-prompts preference is left untouched.
  await db
    .update(users)
    .set({ lonelinessSnoozedUntil: null })
    .where(eq(users.id, userId));
  res.status(201).json(created);
});

// Settings — toggle quarterly prompts entirely on/off, or snooze the next
// prompt by N weeks. Both are user-initiated via the Set tab.
router.post("/loneliness-checkins/preferences", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { promptDisabled, snoozeWeeks } = req.body as {
    promptDisabled?: boolean;
    snoozeWeeks?: number;
  };
  const patch: Partial<typeof users.$inferInsert> = {};
  if (promptDisabled !== undefined) {
    patch.lonelinessPromptDisabled = !!promptDisabled;
    // Re-enabling prompting clears any lingering snooze so the user isn't
    // surprised by the home card not appearing for weeks.
    if (!promptDisabled) patch.lonelinessSnoozedUntil = null;
  }
  if (snoozeWeeks !== undefined) {
    if (snoozeWeeks === 0 || snoozeWeeks === null) {
      patch.lonelinessSnoozedUntil = null;
    } else if (
      typeof snoozeWeeks === "number" &&
      snoozeWeeks > 0 &&
      snoozeWeeks <= 52
    ) {
      patch.lonelinessSnoozedUntil = new Date(
        Date.now() + snoozeWeeks * 7 * 24 * 60 * 60 * 1000,
      );
    } else {
      res.status(400).json({ error: "snoozeWeeks must be 0-52" });
      return;
    }
  }
  if (Object.keys(patch).length === 0) {
    res.status(400).json({ error: "no preference fields provided" });
    return;
  }
  const [updated] = await db
    .update(users)
    .set(patch)
    .where(eq(users.id, userId))
    .returning();
  res.json({
    promptDisabled: updated.lonelinessPromptDisabled,
    snoozedUntil: updated.lonelinessSnoozedUntil,
  });
});

export default router;
