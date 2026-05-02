import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { hangLogs, contacts } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const router: IRouter = Router();

router.post("/hang-logs", async (req, res) => {
  const { contactId, occurredAt, durationMinutes, placeName, activityDescription, wasInPerson } = req.body;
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

  const hoursAdded = Math.round((durationMinutes / 60) * 10);
  const [contact] = await db.select().from(contacts).where(eq(contacts.id, contactId));
  if (contact) {
    await db
      .update(contacts)
      .set({
        totalHallHours: (contact.totalHallHours || 0) + hoursAdded,
        lastHangAt: new Date(),
      })
      .where(eq(contacts.id, contactId));
  }

  res.status(201).json(log);
});

export default router;
