import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { hangs, invitations, contacts, hangLogs, users } from "@workspace/db/schema";
import { eq, inArray } from "drizzle-orm";
import { anthropic } from "@workspace/integrations-anthropic-ai";

const router: IRouter = Router();
const MODEL = "claude-sonnet-4-6";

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
    placeKind?: "suggested" | "searched" | "home" | "custom";
    scheduledAt?: string;
    durationMinutes?: number;
    vibe?: "chill" | "catch_up" | "activity" | "celebration";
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
      placeKind,
      scheduledAt: scheduledAt ? new Date(scheduledAt) : undefined,
      durationMinutes,
      vibe,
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

// Generate per-contact Claude invites for a hang and persist them
router.post("/hangs/:id/generate-invites", async (req, res) => {
  const id = parseInt(req.params.id);
  const [hang] = await db.select().from(hangs).where(eq(hangs.id, id));
  if (!hang) {
    res.status(404).json({ error: "Hang not found" });
    return;
  }

  const invitationRows = await db.select().from(invitations).where(eq(invitations.hangId, id));
  if (!invitationRows.length) {
    res.json([]);
    return;
  }

  const contactIds = invitationRows.map((i) => i.contactId);
  const contactRows = await db.select().from(contacts).where(inArray(contacts.id, contactIds));
  const contactMap = new Map(contactRows.map((c) => [c.id, c]));

  const [host] = await db.select().from(users).where(eq(users.id, hang.hostUserId));
  const hostName = host?.name ?? "Tarik";

  const dateStr = hang.scheduledAt
    ? new Date(hang.scheduledAt).toLocaleDateString("en-US", {
        weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit",
      })
    : "TBD";

  const results = [];
  for (const inv of invitationRows) {
    const contact = contactMap.get(inv.contactId);
    if (!contact) continue;

    const prompt = `You are writing a 1:1 SMS invite from ${hostName} to ${contact.name}.

Constraints:
- 2–3 lines max. Warm but not corny.
- Reference one specific shared detail from their history if possible.
- End with a clear yes/no ask.
- Output the message text only — no quotes, no preamble.

Context:
- Days since last hangout: ${daysSince(contact.lastHangAt) ?? "unknown"}
- Hall hours together: ${contact.totalHallHours ?? 0}h (friendship depth measure)
- Notes: ${contact.notes || "none"}
- Family/partner info: ${contact.familyNotes || "none"}
- Shared interests: ${contact.obsessions?.join(", ") || "none noted"}
- Plan: ${hang.placeName || "somewhere good"} on ${dateStr}, ${hang.durationMinutes ?? 90} minutes
- Vibe: ${hang.vibe ?? "chill"}

Output the message text only.`;

    let messageText = "";
    try {
      const message = await anthropic.messages.create({
        model: MODEL,
        max_tokens: 200,
        messages: [{ role: "user", content: prompt }],
      });
      messageText = message.content[0]?.type === "text" ? message.content[0].text : "";
    } catch {
      messageText = `Hey ${contact.name.split(" ")[0]}, want to grab some time together at ${hang.placeName ?? "a good spot"} on ${dateStr}?`;
    }

    const [updated] = await db
      .update(invitations)
      .set({ messageText })
      .where(eq(invitations.id, inv.id))
      .returning();

    results.push({
      invitationId: inv.id,
      contactId: inv.contactId,
      contactName: contact.name,
      messageText,
      rsvpToken: updated.rsvpToken,
    });
  }
  res.json(results);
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
