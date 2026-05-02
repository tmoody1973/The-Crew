import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { hangLogs, contacts } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const router: IRouter = Router();

router.post("/hang-logs", async (req, res) => {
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

  // Add whole hours (rounded) to totalHallHours
  const hoursToAdd = Math.round(durationMinutes / 60);
  const [contact] = await db.select().from(contacts).where(eq(contacts.id, contactId));
  if (contact) {
    await db
      .update(contacts)
      .set({
        totalHallHours: (contact.totalHallHours ?? 0) + hoursToAdd,
        lastHangAt: new Date(),
      })
      .where(eq(contacts.id, contactId));
  }

  res.status(201).json(log);
});

export default router;
