import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { hangs, invitations, contacts, hangLogs, users } from "@workspace/db/schema";
import { eq, inArray, and, desc } from "drizzle-orm";
import { anthropic } from "@workspace/integrations-anthropic-ai";
import { requireAuth, getUserId } from "../lib/auth";

const router: IRouter = Router();
const MODEL = "claude-sonnet-4-6";

function daysSince(date: Date | null | undefined): number | null {
  if (!date) return null;
  return Math.floor((Date.now() - new Date(date).getTime()) / (1000 * 60 * 60 * 24));
}

function generateToken(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

// Accept ISO strings, RFC dates, or human strings. Falls back to null on
// anything Drizzle's pg timestamp mapper would reject.
function safeParseDate(input: unknown): Date | null {
  if (!input) return null;
  if (input instanceof Date) return isNaN(input.getTime()) ? null : input;
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const direct = new Date(trimmed);
  if (!isNaN(direct.getTime())) return direct;
  // Loose parse: phrases like "Saturday 2pm" can't be cast to a timestamp;
  // store null and keep the human string elsewhere if needed in the future.
  return null;
}

router.get("/hangs", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const hangRows = await db
    .select()
    .from(hangs)
    .where(eq(hangs.hostUserId, userId))
    .orderBy(desc(hangs.createdAt));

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

router.post("/hangs", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { contactIds, placeName, placeAddress, placeId, placeKind, scheduledAt, durationMinutes, vibe } = req.body as {
    contactIds: number[];
    placeName?: string;
    placeAddress?: string;
    placeId?: string;
    placeKind?: "suggested" | "searched" | "home" | "custom";
    scheduledAt?: string;
    durationMinutes?: number;
    vibe?: "chill" | "catch_up" | "activity" | "celebration";
  };
  if (!contactIds?.length) {
    res.status(400).json({ error: "contactIds is required" });
    return;
  }
  // Verify ownership of all referenced contacts
  const referenced = await db
    .select()
    .from(contacts)
    .where(and(inArray(contacts.id, contactIds), eq(contacts.userId, userId)));
  if (referenced.length !== contactIds.length) {
    res.status(403).json({ error: "Some contacts do not belong to you" });
    return;
  }
  const [hang] = await db
    .insert(hangs)
    .values({
      hostUserId: userId,
      placeName,
      placeAddress,
      placeId,
      placeKind,
      scheduledAt: safeParseDate(scheduledAt),
      durationMinutes,
      vibe,
      status: "draft",
    })
    .returning();

  for (const contactId of contactIds) {
    const contact = referenced.find((c) => c.id === contactId);
    await db.insert(invitations).values({
      hangId: hang.id,
      contactId,
      rsvpToken: generateToken(),
      status: "drafted",
      channel: contact?.preferredChannel ?? "sms",
    });
  }
  res.status(201).json(hang);
});

async function ownedHang(userId: number, id: number) {
  const [hang] = await db
    .select()
    .from(hangs)
    .where(and(eq(hangs.id, id), eq(hangs.hostUserId, userId)));
  return hang ?? null;
}

router.get("/hangs/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const hang = await ownedHang(userId, id);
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

router.patch("/hangs/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const existing = await ownedHang(userId, id);
  if (!existing) {
    res.status(404).json({ error: "Hang not found" });
    return;
  }
  const { placeName, placeAddress, placeId, placeKind, scheduledAt, durationMinutes, vibe, status } = req.body as Partial<{
    placeName: string;
    placeAddress: string;
    placeId: string;
    placeKind: "suggested" | "searched" | "home" | "custom";
    scheduledAt: string;
    durationMinutes: number;
    vibe: "chill" | "catch_up" | "activity" | "celebration";
    status: "draft" | "sent" | "confirmed" | "completed" | "cancelled";
  }>;
  const [updated] = await db
    .update(hangs)
    .set({
      placeName,
      placeAddress,
      placeId,
      placeKind,
      scheduledAt: safeParseDate(scheduledAt),
      durationMinutes,
      vibe,
      status,
    })
    .where(eq(hangs.id, id))
    .returning();
  res.json(updated);
});

router.delete("/hangs/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const existing = await ownedHang(userId, id);
  if (!existing) {
    res.status(404).json({ error: "Hang not found" });
    return;
  }
  await db.delete(invitations).where(eq(invitations.hangId, id));
  await db.delete(hangs).where(eq(hangs.id, id));
  res.status(204).send();
});

// Generate per-contact Claude invites for a hang and persist them
router.post("/hangs/:id/generate-invites", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const hang = await ownedHang(userId, id);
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

router.post("/hangs/:id/recap", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const hang = await ownedHang(userId, id);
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
  // Hall hours are stored as a real (decimal) so a 90-minute hang adds 1.5h
  // instead of rounding away the partial hour.
  const hoursToAdd = hangDuration / 60;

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

// GET /hangs/:id/ics — download iCalendar file for confirmed hang
router.get("/hangs/:id/ics", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const hang = await ownedHang(userId, id);
  if (!hang) {
    res.status(404).json({ error: "Hang not found" });
    return;
  }
  // If no concrete time was set, default the calendar entry to tomorrow at
  // 7pm so the user gets a useful placeholder they can drag in their calendar.
  let start: Date;
  if (hang.scheduledAt) {
    start = new Date(hang.scheduledAt);
  } else {
    start = new Date();
    start.setDate(start.getDate() + 1);
    start.setHours(19, 0, 0, 0);
  }
  const end = new Date(start.getTime() + (hang.durationMinutes ?? 90) * 60 * 1000);
  const fmt = (d: Date) =>
    d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const summary = `Hang at ${hang.placeName ?? "TBD"}`;
  const description = (hang.recapNote ?? `${hang.vibe ?? "chill"} hang via The Crew`).replace(/\n/g, "\\n");
  const location = (hang.placeAddress ?? hang.placeName ?? "").replace(/,/g, "\\,");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//The Crew//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:hang-${hang.id}@thecrew.app`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    `LOCATION:${location}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="hang-${hang.id}.ics"`);
  res.send(ics);
});

export default router;
