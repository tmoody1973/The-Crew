import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { asyncRituals, contacts } from "@workspace/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { requireAuth, getUserId } from "../lib/auth";
import { recomputeRitualSchedule } from "../lib/rituals";

const router: IRouter = Router();

const VALID_TYPES = ["voice_memo", "phone_call", "video_call", "letter", "postcard"] as const;
const VALID_CADENCES = ["weekly", "biweekly", "monthly", "custom"] as const;
type RitualType = (typeof VALID_TYPES)[number];
type RitualCadence = (typeof VALID_CADENCES)[number];

function autoLabel(type: RitualType, cadence: RitualCadence): string {
  const t: Record<RitualType, string> = {
    voice_memo: "Voice memo",
    phone_call: "Phone call",
    video_call: "Video call",
    letter: "Letter",
    postcard: "Postcard",
  };
  const c: Record<RitualCadence, string> = {
    weekly: "weekly",
    biweekly: "every 2 weeks",
    monthly: "monthly",
    custom: "on a custom rhythm",
  };
  return `${t[type]} ${c[cadence]}`;
}

router.get("/rituals", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const rows = await db
    .select()
    .from(asyncRituals)
    .where(eq(asyncRituals.userId, userId))
    .orderBy(desc(asyncRituals.createdAt));
  res.json(rows);
});

router.get("/contacts/:id/rituals", requireAuth, async (req, res) => {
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
    .from(asyncRituals)
    .where(and(eq(asyncRituals.contactId, id), eq(asyncRituals.userId, userId)))
    .orderBy(desc(asyncRituals.createdAt));
  res.json(rows);
});

router.post("/rituals", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { contactId, type, cadence, dayOfWeek, timeOfDay, intervalDays, label } =
    req.body as {
      contactId?: number;
      type?: string;
      cadence?: string;
      dayOfWeek?: number | null;
      timeOfDay?: string | null;
      intervalDays?: number | null;
      label?: string;
    };
  if (
    !contactId ||
    !type ||
    !cadence ||
    !VALID_TYPES.includes(type as RitualType) ||
    !VALID_CADENCES.includes(cadence as RitualCadence)
  ) {
    res.status(400).json({ error: "contactId, valid type, and valid cadence required" });
    return;
  }
  const [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, contactId), eq(contacts.userId, userId)));
  if (!contact) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }
  const nextDueAt = recomputeRitualSchedule(
    {
      cadence: cadence as RitualCadence,
      dayOfWeek: dayOfWeek ?? null,
      timeOfDay: timeOfDay ?? null,
      intervalDays: intervalDays ?? null,
      timezone: contact.timezone ?? null,
    },
    new Date(),
  );
  const [created] = await db
    .insert(asyncRituals)
    .values({
      userId,
      contactId,
      type: type as RitualType,
      cadence: cadence as RitualCadence,
      dayOfWeek: dayOfWeek ?? null,
      timeOfDay: timeOfDay ?? null,
      intervalDays: intervalDays ?? null,
      label: label ?? autoLabel(type as RitualType, cadence as RitualCadence),
      nextDueAt,
    })
    .returning();
  res.status(201).json(created);
});

router.patch("/rituals/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [existing] = await db
    .select()
    .from(asyncRituals)
    .where(and(eq(asyncRituals.id, id), eq(asyncRituals.userId, userId)));
  if (!existing) {
    res.status(404).json({ error: "Ritual not found" });
    return;
  }
  const { type, cadence, dayOfWeek, timeOfDay, intervalDays, active, label } =
    req.body as Partial<{
      type: string;
      cadence: string;
      dayOfWeek: number | null;
      timeOfDay: string | null;
      intervalDays: number | null;
      active: boolean;
      label: string;
    }>;
  const patch: Partial<typeof asyncRituals.$inferInsert> = {};
  if (type !== undefined && VALID_TYPES.includes(type as RitualType)) patch.type = type as RitualType;
  if (cadence !== undefined && VALID_CADENCES.includes(cadence as RitualCadence)) {
    patch.cadence = cadence as RitualCadence;
  }
  if (dayOfWeek !== undefined) patch.dayOfWeek = dayOfWeek;
  if (timeOfDay !== undefined) patch.timeOfDay = timeOfDay;
  if (intervalDays !== undefined) patch.intervalDays = intervalDays;
  if (active !== undefined) patch.active = active;
  if (label !== undefined) patch.label = label;

  if (Object.keys(patch).length === 0) {
    res.json(existing);
    return;
  }
  if (
    patch.cadence ||
    patch.intervalDays !== undefined ||
    patch.dayOfWeek !== undefined ||
    patch.timeOfDay !== undefined
  ) {
    const [contact] = await db
      .select()
      .from(contacts)
      .where(eq(contacts.id, existing.contactId));
    patch.nextDueAt = recomputeRitualSchedule(
      {
        cadence: (patch.cadence ?? existing.cadence) as RitualCadence,
        dayOfWeek: patch.dayOfWeek ?? existing.dayOfWeek,
        timeOfDay: patch.timeOfDay ?? existing.timeOfDay,
        intervalDays: patch.intervalDays ?? existing.intervalDays,
        timezone: contact?.timezone ?? null,
      },
      existing.lastFulfilledAt ?? new Date(),
    );
  }

  const [updated] = await db
    .update(asyncRituals)
    .set(patch)
    .where(eq(asyncRituals.id, id))
    .returning();
  res.json(updated);
});

router.delete("/rituals/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [existing] = await db
    .select()
    .from(asyncRituals)
    .where(and(eq(asyncRituals.id, id), eq(asyncRituals.userId, userId)));
  if (!existing) {
    res.status(404).json({ error: "Ritual not found" });
    return;
  }
  await db.delete(asyncRituals).where(eq(asyncRituals.id, id));
  res.status(204).send();
});

export default router;
