import crypto from "node:crypto";
import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { hangs, invitations, contacts, hangLogs, users } from "@workspace/db/schema";
import { eq, inArray, and, desc } from "drizzle-orm";
import { anthropic } from "@workspace/integrations-anthropic-ai";
import { requireAuth, getUserId } from "../lib/auth";
import { buildIcsFromHang } from "../lib/ics";
import { ObjectStorageService } from "../lib/objectStorage";
import { pushHangToGoogleCalendar } from "../lib/googleCalendar";
import { logger } from "../lib/logger";

const objectStorage = new ObjectStorageService();

// Swap the stored objectPath in `recapVoiceMemoUrl` for a fresh short-lived
// signed GET URL. Storing the path (not a URL) keeps authz scoped: the asset
// is only retrievable through endpoints that resolved ownership first.
async function withSignedMemoUrl<T extends { recapVoiceMemoUrl: string | null }>(
  hang: T,
): Promise<T> {
  const path = hang.recapVoiceMemoUrl;
  if (!path || !path.startsWith("/objects/")) return hang;
  try {
    const signed = await objectStorage.getObjectEntitySignedGetURL(path, 3600);
    return { ...hang, recapVoiceMemoUrl: signed };
  } catch {
    return { ...hang, recapVoiceMemoUrl: null };
  }
}

const router: IRouter = Router();
const MODEL = "claude-sonnet-4-6";

function daysSince(date: Date | null | undefined): number | null {
  if (!date) return null;
  return Math.floor((Date.now() - new Date(date).getTime()) / (1000 * 60 * 60 * 24));
}

// RSVP tokens act as bearer credentials for the public /r/:token endpoint, so
// they must come from a CSPRNG. 192 bits of entropy → 32 url-safe chars.
function generateToken(): string {
  return crypto.randomBytes(24).toString("base64url");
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

  const result = await Promise.all(
    hangRows.map(async (hang) => {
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
      const signed = await withSignedMemoUrl(hang);
      return { ...signed, invitations: hangInvitations };
    }),
  );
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
  const signed = await withSignedMemoUrl(hang);
  res.json({ ...signed, invitations: hangInvitations });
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
  // Only overwrite fields the client actually sent. Otherwise a PATCH that
  // just flips status to "confirmed" would null out scheduledAt (and skip
  // the auto-push below because the helper requires a scheduled time).
  const patch: Partial<typeof hangs.$inferInsert> = {};
  if (placeName !== undefined) patch.placeName = placeName;
  if (placeAddress !== undefined) patch.placeAddress = placeAddress;
  if (placeId !== undefined) patch.placeId = placeId;
  if (placeKind !== undefined) patch.placeKind = placeKind;
  if (scheduledAt !== undefined) patch.scheduledAt = safeParseDate(scheduledAt);
  if (durationMinutes !== undefined) patch.durationMinutes = durationMinutes;
  if (vibe !== undefined) patch.vibe = vibe;
  if (status !== undefined) patch.status = status;

  const [updated] = await db
    .update(hangs)
    .set(patch)
    .where(eq(hangs.id, id))
    .returning();

  // Auto-push to Google Calendar when the hang transitions into "confirmed".
  // Best-effort: never fail the PATCH if Google is unreachable or the user
  // hasn't connected calendar — they can still use the manual "→ G·CAL" button.
  if (
    status === "confirmed" &&
    existing.status !== "confirmed" &&
    updated?.scheduledAt
  ) {
    try {
      const result = await pushHangToGoogleCalendar(userId, id);
      if (!result.ok && result.reason !== "not_connected") {
        logger.warn(
          { hangId: id, reason: result.reason, status: result.status },
          "Auto-push to Google Calendar failed",
        );
      }
    } catch (err) {
      logger.warn({ err, hangId: id }, "Auto-push to Google Calendar threw");
    }
  }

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

    // Pull the most recent hang log so we can fill <<LAST_PLACE>> /
    // <<LAST_ACTIVITY>> in the spec-mandated prompt template.
    const [lastLog] = await db
      .select()
      .from(hangLogs)
      .where(eq(hangLogs.contactId, contact.id))
      .orderBy(desc(hangLogs.occurredAt))
      .limit(1);
    const lastPlace = lastLog?.placeName ?? "unknown";
    const lastActivity = lastLog?.activityDescription ?? "unknown";

    // Hardcoded prompt template per spec — do not paraphrase.
    const prompt =
      `You are writing a 1:1 SMS invite from ${hostName} to ${contact.name}.\n` +
      `Constraints: 2-3 lines max. Warm but not corny. Reference one specific shared detail from history if appropriate. End with a clear ask.\n` +
      `Context: Days since last hangout: ${daysSince(contact.lastHangAt) ?? "unknown"}. ` +
      `Last hangout: ${lastPlace}, ${lastActivity}. ` +
      `Notes: ${contact.notes || "none"}. ` +
      `Family: ${contact.familyNotes || "none"}. ` +
      `Plan: ${hang.placeName || "somewhere good"} on ${dateStr}, ${hang.durationMinutes ?? 90}.  ` +
      `Vibe: ${hang.vibe ?? "chill"}.\n` +
      `Output the message text only. No preamble, no quotes.`;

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
  const { recapNote, recapPhotoUrl, recapVoiceMemoUrl, durationMinutes } = req.body as {
    recapNote?: string;
    recapPhotoUrl?: string;
    recapVoiceMemoUrl?: string;
    durationMinutes?: number;
  };

  // Same canonical-path guard as POST /hangs/:id/voice-memo: only accept the
  // objectPath returned by the upload endpoint, never an arbitrary URL.
  if (recapVoiceMemoUrl !== undefined && recapVoiceMemoUrl !== null) {
    if (
      typeof recapVoiceMemoUrl !== "string" ||
      !/^\/objects\/[A-Za-z0-9._\-/]+$/.test(recapVoiceMemoUrl)
    ) {
      res.status(400).json({ error: "recapVoiceMemoUrl must be a valid object path" });
      return;
    }
  }

  const [updatedHang] = await db
    .update(hangs)
    .set({
      recapNote,
      recapPhotoUrl,
      // Only overwrite the previously-attached memo if the client explicitly sent one
      // (avoids clobbering a memo saved earlier from the standalone voice-memo screen).
      ...(recapVoiceMemoUrl !== undefined ? { recapVoiceMemoUrl } : {}),
      recappedAt: new Date(),
      status: "completed",
    })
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

  const signedHang = await withSignedMemoUrl(updatedHang);
  res.json({ hang: signedHang, updatedContacts });
});

// POST /hangs/:id/voice-memo — attach a recorded voice memo URL to the hang
router.post("/hangs/:id/voice-memo", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const hang = await ownedHang(userId, id);
  if (!hang) {
    res.status(404).json({ error: "Hang not found" });
    return;
  }
  const { voiceMemoUrl } = req.body as { voiceMemoUrl?: string };
  // Clients send the canonical objectPath ("/objects/uploads/<uuid>") returned
  // by the upload endpoint. Reject anything else so we don't end up storing
  // arbitrary URLs that would bypass our signed-URL playback flow.
  if (
    !voiceMemoUrl ||
    typeof voiceMemoUrl !== "string" ||
    !/^\/objects\/[A-Za-z0-9._\-/]+$/.test(voiceMemoUrl)
  ) {
    res.status(400).json({ error: "voiceMemoUrl must be a valid object path" });
    return;
  }
  const [updated] = await db
    .update(hangs)
    .set({ recapVoiceMemoUrl: voiceMemoUrl })
    .where(eq(hangs.id, id))
    .returning();
  const signed = await withSignedMemoUrl(updated);
  res.json(signed);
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
  const ics = buildIcsFromHang({
    id: hang.id,
    placeName: hang.placeName,
    placeAddress: hang.placeAddress,
    scheduledAt: hang.scheduledAt,
    durationMinutes: hang.durationMinutes,
    vibe: hang.vibe,
    recapNote: hang.recapNote,
  });
  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="hang-${hang.id}.ics"`);
  res.send(ics);
});

export default router;
