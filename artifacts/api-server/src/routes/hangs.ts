import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { hangs, invitations, contacts, hangLogs } from "@workspace/db/schema";
import { eq, inArray } from "drizzle-orm";

const router: IRouter = Router();

function daysSince(date: Date | null | undefined): number | null {
  if (!date) return null;
  return Math.floor((Date.now() - new Date(date).getTime()) / (1000 * 60 * 60 * 24));
}

function generateToken(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

router.get("/hangs", async (_req, res) => {
  const hangRows = await db.select().from(hangs).orderBy(hangs.createdAt);
  const hangIds = hangRows.map((h) => h.id);
  if (hangIds.length === 0) {
    res.json([]);
    return;
  }
  const invitationRows = await db
    .select()
    .from(invitations)
    .where(inArray(invitations.hangId, hangIds));
  const contactIds = [...new Set(invitationRows.map((i) => i.contactId))];
  const contactRows = contactIds.length > 0
    ? await db.select().from(contacts).where(inArray(contacts.id, contactIds))
    : [];
  const contactMap = new Map(contactRows.map((c) => [c.id, c]));

  const result = hangRows.map((hang) => {
    const hangInvitations = invitationRows
      .filter((i) => i.hangId === hang.id)
      .map((inv) => ({
        ...inv,
        contact: { ...contactMap.get(inv.contactId)!, daysSinceLastHang: daysSince(contactMap.get(inv.contactId)?.lastHangAt) },
      }));
    return { ...hang, invitations: hangInvitations };
  });
  res.json(result);
});

router.post("/hangs", async (req, res) => {
  const { hostUserId, contactIds, placeName, placeAddress, placeId, placeKind, scheduledAt, durationMinutes, vibe } = req.body;
  if (!hostUserId || !contactIds?.length) {
    res.status(400).json({ error: "hostUserId and contactIds are required" });
    return;
  }
  const [hang] = await db
    .insert(hangs)
    .values({ hostUserId, placeName, placeAddress, placeId, placeKind, scheduledAt, durationMinutes, vibe, status: "draft" })
    .returning();

  for (const contactId of contactIds) {
    await db.insert(invitations).values({
      hangId: hang.id,
      contactId,
      rsvpToken: generateToken(),
      status: "drafted",
      channel: "sms",
    });
  }
  res.status(201).json(hang);
});

router.get("/hangs/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const [hang] = await db.select().from(hangs).where(eq(hangs.id, id));
  if (!hang) {
    res.status(404).json({ error: "Hang not found" });
    return;
  }
  const invitationRows = await db.select().from(invitations).where(eq(invitations.hangId, id));
  const contactIds = invitationRows.map((i) => i.contactId);
  const contactRows = contactIds.length > 0
    ? await db.select().from(contacts).where(inArray(contacts.id, contactIds))
    : [];
  const contactMap = new Map(contactRows.map((c) => [c.id, c]));
  const hangInvitations = invitationRows.map((inv) => ({
    ...inv,
    contact: { ...contactMap.get(inv.contactId)!, daysSinceLastHang: daysSince(contactMap.get(inv.contactId)?.lastHangAt) },
  }));
  res.json({ ...hang, invitations: hangInvitations });
});

router.patch("/hangs/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const [existing] = await db.select().from(hangs).where(eq(hangs.id, id));
  if (!existing) {
    res.status(404).json({ error: "Hang not found" });
    return;
  }
  const { placeName, placeAddress, placeId, placeKind, scheduledAt, durationMinutes, vibe, status } = req.body;
  const [updated] = await db
    .update(hangs)
    .set({ placeName, placeAddress, placeId, placeKind, scheduledAt, durationMinutes, vibe, status })
    .where(eq(hangs.id, id))
    .returning();
  res.json(updated);
});

router.post("/hangs/:id/recap", async (req, res) => {
  const id = parseInt(req.params.id);
  const [hang] = await db.select().from(hangs).where(eq(hangs.id, id));
  if (!hang) {
    res.status(404).json({ error: "Hang not found" });
    return;
  }
  const { recapNote, recapPhotoUrl, durationMinutes } = req.body;

  const [updatedHang] = await db
    .update(hangs)
    .set({ recapNote, recapPhotoUrl, recappedAt: new Date(), status: "completed" })
    .where(eq(hangs.id, id))
    .returning();

  const invitationRows = await db
    .select()
    .from(invitations)
    .where(eq(invitations.hangId, id));

  const yesInvitations = invitationRows.filter((i) => i.status === "yes" || i.status === "drafted" || i.status === "sent");
  const updatedContacts = [];

  for (const inv of yesInvitations) {
    const [contact] = await db.select().from(contacts).where(eq(contacts.id, inv.contactId));
    if (!contact) continue;

    const hoursAdded = (durationMinutes || 60) / 60;
    const newHours = (contact.totalHallHours || 0) + Math.round(hoursAdded * 10);

    await db
      .update(contacts)
      .set({ totalHallHours: newHours, lastHangAt: new Date() })
      .where(eq(contacts.id, contact.id));

    await db.insert(hangLogs).values({
      contactId: contact.id,
      occurredAt: hang.scheduledAt || new Date(),
      durationMinutes: durationMinutes || 60,
      placeName: hang.placeName,
      activityDescription: recapNote,
      wasInPerson: true,
    });

    updatedContacts.push({
      contactId: contact.id,
      contactName: contact.name,
      previousHours: contact.totalHallHours || 0,
      newHours,
      hoursAdded,
    });
  }

  res.json({ hang: updatedHang, updatedContacts });
});

export default router;
