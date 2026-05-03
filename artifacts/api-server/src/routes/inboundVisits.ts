import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { inboundVisits, contacts } from "@workspace/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { requireAuth, getUserId } from "../lib/auth";

const router: IRouter = Router();

function safeDate(input: unknown): string | null {
  if (typeof input !== "string" || !input.trim()) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

router.get("/inbound-visits", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const rows = await db
    .select()
    .from(inboundVisits)
    .where(eq(inboundVisits.userId, userId))
    .orderBy(desc(inboundVisits.startDate));
  res.json(rows);
});

router.post("/inbound-visits", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { contactId, startDate, endDate, note } = req.body as {
    contactId?: number;
    startDate?: string;
    endDate?: string;
    note?: string;
  };
  const start = safeDate(startDate);
  const end = safeDate(endDate);
  if (!contactId || !start || !end) {
    res.status(400).json({ error: "contactId, startDate, endDate required (YYYY-MM-DD)" });
    return;
  }
  if (end < start) {
    res.status(400).json({ error: "endDate must be on or after startDate" });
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
  const [created] = await db
    .insert(inboundVisits)
    .values({ userId, contactId, startDate: start, endDate: end, note: note ?? null })
    .returning();
  res.status(201).json(created);
});

router.delete("/inbound-visits/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [existing] = await db
    .select()
    .from(inboundVisits)
    .where(and(eq(inboundVisits.id, id), eq(inboundVisits.userId, userId)));
  if (!existing) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }
  await db.delete(inboundVisits).where(eq(inboundVisits.id, id));
  res.status(204).send();
});

export default router;
