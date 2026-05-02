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

router.get("/hangs", async (req, res) => {
  const userId = parseInt((req.query.userId as string) || "1");
  const hangRows = await db
    .select()
    .from(hangs)
    .where(eq(hangs.hostUserId, userId))
    .orderBy(hangs.createdAt);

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
      .map((inv) => {
        const contact = contactMap.get(inv.contactId);
        return {
          ...inv,
          contact: contact
            ? { ...contact, daysSinceLastHang: daysSince(contact.lastHangAt) }
            : null,
        };
      });
    return { ...hang, invitations: hangInvitations };
  });
  res.json(result);
});

router.post("/hangs", async (req, res) => {
  const { hostUserId, contactIds, placeName, placeAddress, placeId, placeKind, scheduledAt, durationMinutes, vibe } = req.body as {
    hostUserId: number;
    contactIds: number[];
    placeName?: string;
    placeAddress?: string;
    placeId?: string;
    placeKind?: string;
    scheduledAt?: string;
    durationMinutes?: number;
    vibe?: string;
  };
  if (!hostUserId || !contactIds?.length) {
    res.status(400).json({ error: "hostUserId and contactIds are required" });
    return;
  }
  const [hang] = await db
    .insert(hangs)
    .values({
      hostUserId,
      placeName,
      placeAddress,
      placeId,
      placeKind: placeKind as "suggested" | "searched" | "home" | "custom" | undefined,
      scheduledAt: scheduledAt ? new Date(scheduledAt) : undefined,
      durationMinutes,
      vibe: vibe as "chill" | "catch_up" | "activity" | "celebration" | undefined,
      status: "draft",
    })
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
  const hangInvitations = invitationRows.map((inv) => {
    const contact = contactMap.get(inv.contactId);
    return {
      ...inv,
      contact: contact
        ? { ...contact, daysSinceLastHang: daysSince(contact.lastHangAt) }
        : null,
    };
  });
  res.json({ ...hang, invitations: hangInvitations });
});

router.patch("/hangs/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const [existing] = await db.select().from(hangs).where(eq(hangs.id, id));
  if (!existing) {
    res.status(404).json({ error: "Hang not found" });
    return;
  }
  const { placeName, placeAddress, placeId, placeKind, scheduledAt, durationMinutes, vibe, status } = req.body as {
    placeName?: string;
    placeAddress?: string;
    placeId?: string;
    placeKind?: "suggested" | "searched" | "home" | "custom";
    scheduledAt?: string;
    durationMinutes?: number;
    vibe?: "chill" | "catch_up" | "activity" | "celebration";
    status?: "draft" | "sent" | "confirmed" | "completed" | "cancelled";
  };
  const [updated] = await db
    .update(hangs)
    .set({
      placeName,
      placeAddress,
      placeId,
      placeKind,
      scheduledAt: scheduledAt ? new Date(scheduledAt) : undefined,
      durationMinutes,
      vibe,
      status,
    })
    .where(eq(hangs.id, id))
    .returning();
  res.json(updated);
});

router.post("/hangs/:id/generate-invites", async (req, res) => {
  // This endpoint proxies to the claude route logic for convenience
  // The actual AI call is in /api/claude/generate-invites
  // This just returns the current invitations for the hang
  const id = parseInt(req.params.id);
  const [hang] = await db.select().from(hangs).where(eq(hangs.id, id));
  if (!hang) {
    res.status(404).json({ error: "Hang not found" });
    return;
  }
  const invitationRows = await db.select().from(invitations).where(eq(invitations.hangId, id));
  res.json(invitationRows);
});

router.post("/hangs/:id/recap", async (req, res) => {
  const id = parseInt(req.params.id);
  const [hang] = await db.select().from(hangs).where(eq(hangs.id, id));
  if (!hang) {
    res.status(404).json({ error: "Hang not found" });
    return;
  }
  const { recapNote, recapPhotoUrl, durationMinutes } = req.body as {
    recapNote?: string;
    recapPhotoUrl?: string;
    durationMinutes?: number;
  };

  const [updatedHang] = await db
    .update(hangs)
    .set({ recapNote, recapPhotoUrl, recappedAt: new Date(), status: "completed" })
    .where(eq(hangs.id, id))
    .returning();

  const invitationRows = await db
    .select()
    .from(invitations)
    .where(eq(invitations.hangId, id));

  const hangDuration = durationMinutes ?? hang.durationMinutes ?? 60;
  // Add whole hours (rounded) — totalHallHours is stored as integer raw hours
  const hoursToAdd = Math.round(hangDuration / 60);

  const updatedContacts = [];

  for (const inv of invitationRows) {
    const [contact] = await db.select().from(contacts).where(eq(contacts.id, inv.contactId));
    if (!contact) continue;

    const previousHours = contact.totalHallHours ?? 0;
    const newHours = previousHours + hoursToAdd;

    await db
      .update(contacts)
      .set({ totalHallHours: newHours, lastHangAt: new Date() })
      .where(eq(contacts.id, contact.id));

    await db.insert(hangLogs).values({
      contactId: contact.id,
      occurredAt: hang.scheduledAt ?? new Date(),
      durationMinutes: hangDuration,
      placeName: hang.placeName,
      activityDescription: recapNote,
      wasInPerson: true,
    });

    updatedContacts.push({
      contactId: contact.id,
      contactName: contact.name,
      previousHours,
      newHours,
      hoursAdded: hoursToAdd,
    });
  }

  res.json({ hang: updatedHang, updatedContacts });
});

export default router;
