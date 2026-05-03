import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  touches,
  contacts,
  asyncRituals,
  TOUCH_TYPE_WEIGHTS,
  TOUCH_TYPE_DEFAULT_MINUTES,
} from "@workspace/db/schema";
import { eq, and, desc, sql, max } from "drizzle-orm";
import { requireAuth, getUserId } from "../lib/auth";
import { recomputeRitualSchedule } from "../lib/rituals";

const router: IRouter = Router();

type TouchType = "voice_memo" | "phone_call" | "video_call" | "letter" | "postcard";
const VALID_TYPES: TouchType[] = ["voice_memo", "phone_call", "video_call", "letter", "postcard"];

router.post("/touches", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { contactId, type, durationMinutes, occurredAt, note } = req.body as {
    contactId?: number;
    type?: string;
    durationMinutes?: number;
    occurredAt?: string;
    note?: string;
  };
  if (!contactId || !type || !VALID_TYPES.includes(type as TouchType)) {
    res.status(400).json({ error: "contactId and a valid type are required" });
    return;
  }
  if (
    durationMinutes !== undefined &&
    (!Number.isFinite(durationMinutes) || durationMinutes <= 0 || durationMinutes > 60 * 24)
  ) {
    res.status(400).json({ error: "durationMinutes must be a positive number under 1440" });
    return;
  }
  // Defense-in-depth: verify contact ownership before mutating ledger.
  const [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, contactId), eq(contacts.userId, userId)));
  if (!contact) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }
  const minutes = durationMinutes ?? TOUCH_TYPE_DEFAULT_MINUTES[type] ?? 30;
  const weight = TOUCH_TYPE_WEIGHTS[type] ?? 0;
  const hoursAdded = (minutes / 60) * weight;
  let occurred: Date;
  if (occurredAt !== undefined) {
    const parsed = new Date(occurredAt);
    if (isNaN(parsed.getTime())) {
      res.status(400).json({ error: "Invalid occurredAt" });
      return;
    }
    occurred = parsed;
  } else {
    occurred = new Date();
  }

  const [touch] = await db
    .insert(touches)
    .values({
      contactId,
      type: type as TouchType,
      durationMinutes: minutes,
      weight,
      hoursAdded,
      occurredAt: occurred,
      note,
    })
    .returning();

  // Atomic increment so concurrent touches don't lose updates. Guard
  // lastTouchAt with greatest() so backfilled older touches don't move it
  // backward.
  await db
    .update(contacts)
    .set({
      asyncHallHours: sql`${contacts.asyncHallHours} + ${hoursAdded}`,
      totalHallHours: sql`${contacts.totalHallHours} + ${hoursAdded}`,
      lastTouchAt: sql`greatest(coalesce(${contacts.lastTouchAt}, to_timestamp(0)), ${occurred})`,
    })
    .where(eq(contacts.id, contactId));

  // Fulfill ALL active rituals matching this touch type — there may be more
  // than one (e.g. a weekly voice memo and a monthly phone call). Slide each
  // forward by its own cadence.
  const matchingRituals = await db
    .select()
    .from(asyncRituals)
    .where(
      and(
        eq(asyncRituals.contactId, contactId),
        eq(asyncRituals.userId, userId),
        eq(asyncRituals.active, true),
        eq(asyncRituals.type, type as TouchType),
      ),
    );
  for (const ritual of matchingRituals) {
    const next = recomputeRitualSchedule(
      { ...ritual, timezone: contact.timezone ?? null },
      occurred,
    );
    await db
      .update(asyncRituals)
      .set({ lastFulfilledAt: occurred, nextDueAt: next })
      .where(eq(asyncRituals.id, ritual.id));
  }

  res.status(201).json(touch);
});

router.delete("/touches/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [touch] = await db.select().from(touches).where(eq(touches.id, id));
  if (!touch) {
    res.status(404).json({ error: "Touch not found" });
    return;
  }
  const [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, touch.contactId), eq(contacts.userId, userId)));
  if (!contact) {
    res.status(403).json({ error: "Not authorized" });
    return;
  }
  await db.delete(touches).where(eq(touches.id, id));
  // Recompute lastTouchAt from the remaining touches so drift reflects the
  // ledger after deletion (could be null if this was the only touch).
  const [{ value: newLastTouchAt } = { value: null }] = await db
    .select({ value: max(touches.occurredAt) })
    .from(touches)
    .where(eq(touches.contactId, contact.id));
  await db
    .update(contacts)
    .set({
      asyncHallHours: sql`greatest(0, ${contacts.asyncHallHours} - ${touch.hoursAdded})`,
      totalHallHours: sql`greatest(0, ${contacts.totalHallHours} - ${touch.hoursAdded})`,
      lastTouchAt: newLastTouchAt,
    })
    .where(eq(contacts.id, contact.id));
  res.status(204).send();
});

router.get("/contacts/:id/touches", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, id), eq(contacts.userId, userId)));
  if (!contact) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }
  const rows = await db
    .select()
    .from(touches)
    .where(eq(touches.contactId, id))
    .orderBy(desc(touches.occurredAt));
  res.json(rows);
});

export default router;
