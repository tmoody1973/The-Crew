import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { contacts, hangLogs } from "@workspace/db/schema";
import { eq, desc } from "drizzle-orm";

const router: IRouter = Router();

function daysSince(date: Date | null | undefined): number | null {
  if (!date) return null;
  return Math.floor((Date.now() - new Date(date).getTime()) / (1000 * 60 * 60 * 24));
}

router.get("/contacts", async (req, res) => {
  const userId = parseInt((req.query.userId as string) || "1");
  const rows = await db
    .select()
    .from(contacts)
    .where(eq(contacts.userId, userId))
    .orderBy(desc(contacts.createdAt));
  const result = rows.map((c) => ({
    ...c,
    daysSinceLastHang: daysSince(c.lastHangAt),
  }));
  res.json(result);
});

router.post("/contacts", async (req, res) => {
  const { userId, name, photoUrl, phone, email, preferredChannel, tier, locality, city, address, howWeMet, familyNotes, obsessions, notes, birthday } = req.body as {
    userId: number;
    name: string;
    photoUrl?: string;
    phone?: string;
    email?: string;
    preferredChannel?: "sms" | "email" | "phone" | "copy";
    tier?: "inner_5" | "sympathy_15" | "affinity_50" | "unranked";
    locality?: "local" | "diaspora";
    city?: string;
    address?: string;
    howWeMet?: string;
    familyNotes?: string;
    obsessions?: string[];
    notes?: string;
    birthday?: string;
  };
  if (!userId || !name) {
    res.status(400).json({ error: "userId and name are required" });
    return;
  }
  const [contact] = await db
    .insert(contacts)
    .values({
      userId,
      name,
      photoUrl,
      phone,
      email,
      preferredChannel,
      tier: tier ?? "unranked",
      locality: locality ?? "local",
      city,
      address,
      howWeMet,
      familyNotes,
      obsessions,
      notes,
      birthday: birthday ?? undefined,
    })
    .returning();
  res.status(201).json({ ...contact, daysSinceLastHang: null });
});

router.get("/contacts/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const [contact] = await db.select().from(contacts).where(eq(contacts.id, id));
  if (!contact) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }
  res.json({ ...contact, daysSinceLastHang: daysSince(contact.lastHangAt) });
});

router.patch("/contacts/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const [existing] = await db.select().from(contacts).where(eq(contacts.id, id));
  if (!existing) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }
  const { name, photoUrl, phone, email, preferredChannel, tier, locality, city, address, howWeMet, familyNotes, obsessions, notes, birthday } = req.body as {
    name?: string;
    photoUrl?: string;
    phone?: string;
    email?: string;
    preferredChannel?: "sms" | "email" | "phone" | "copy";
    tier?: "inner_5" | "sympathy_15" | "affinity_50" | "unranked";
    locality?: "local" | "diaspora";
    city?: string;
    address?: string;
    howWeMet?: string;
    familyNotes?: string;
    obsessions?: string[];
    notes?: string;
    birthday?: string;
  };
  const [updated] = await db
    .update(contacts)
    .set({
      name,
      photoUrl,
      phone,
      email,
      preferredChannel,
      tier,
      locality,
      city,
      address,
      howWeMet,
      familyNotes,
      obsessions,
      notes,
      birthday: birthday ?? undefined,
    })
    .where(eq(contacts.id, id))
    .returning();
  res.json({ ...updated, daysSinceLastHang: daysSince(updated.lastHangAt) });
});

router.delete("/contacts/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const [existing] = await db.select().from(contacts).where(eq(contacts.id, id));
  if (!existing) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }
  await db.delete(contacts).where(eq(contacts.id, id));
  res.status(204).send();
});

router.get("/contacts/:id/logs", async (req, res) => {
  const contactId = parseInt(req.params.id);
  const logs = await db
    .select()
    .from(hangLogs)
    .where(eq(hangLogs.contactId, contactId))
    .orderBy(desc(hangLogs.occurredAt));
  res.json(logs);
});

export default router;
