import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { hangLogs, contacts } from "@workspace/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { requireAuth, getUserId } from "../lib/auth";

const router: IRouter = Router();

router.post("/hang-logs", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { contactId, occurredAt, durationMinutes, placeName, activityDescription, wasInPerson } = req.body as {
    contactId: number;
    occurredAt?: string;
    durationMinutes: number;
    placeName?: string;
    activityDescription?: string;
    wasInPerson?: boolean;
  };
  if (!contactId || !durationMinutes) {
    res.status(400).json({ error: "contactId and durationMinutes are required" });
    return;
  }
  // Verify ownership of contact
  const [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, contactId), eq(contacts.userId, userId)));
  if (!contact) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }
  const [log] = await db
    .insert(hangLogs)
    .values({
      contactId,
      occurredAt: occurredAt ? new Date(occurredAt) : new Date(),
      durationMinutes,
      placeName,
      activityDescription,
      wasInPerson: wasInPerson !== false,
    })
    .returning();

  // Hall hours are stored as a real (decimal) — keep math consistent with the
  // recap flow in hangs.ts so 90 minutes adds 1.5h, not 2h.
  const hoursToAdd = durationMinutes / 60;
  await db
    .update(contacts)
    .set({
      totalHallHours: (contact.totalHallHours ?? 0) + hoursToAdd,
      lastHangAt: new Date(),
    })
    .where(eq(contacts.id, contactId));

  res.status(201).json(log);
});

router.delete("/hang-logs/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [log] = await db.select().from(hangLogs).where(eq(hangLogs.id, id));
  if (!log) {
    res.status(404).json({ error: "Hang log not found" });
    return;
  }
  const [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, log.contactId), eq(contacts.userId, userId)));
  if (!contact) {
    res.status(403).json({ error: "Not authorized" });
    return;
  }
  // Subtract the hours we previously added (decimal, matches recap math)
  const hoursToSubtract = log.durationMinutes / 60;
  await db
    .update(contacts)
    .set({ totalHallHours: Math.max(0, (contact.totalHallHours ?? 0) - hoursToSubtract) })
    .where(eq(contacts.id, log.contactId));
  await db.delete(hangLogs).where(eq(hangLogs.id, id));
  res.status(204).send();
});

export default router;
