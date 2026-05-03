import crypto from "node:crypto";
import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { hangs, invitations, contacts, hangLogs, users } from "@workspace/db/schema";

type ActivityType =
  | "show"
  | "walk"
  | "meal"
  | "hobby"
  | "errand"
  | "game"
  | "work_side_by_side"
  | "build"
  | "talk";

// Human-readable phrasing for AI prompts and surfacing in UI strings. Keep in
// sync with the activityTypeEnum in lib/db/src/schema/crew.ts.
const ACTIVITY_PHRASE: Record<ActivityType, string> = {
  show: "catch a show",
  walk: "go for a walk",
  meal: "grab a meal",
  hobby: "do our hobby thing",
  errand: "knock out an errand together",
  game: "play a game",
  work_side_by_side: "co-work side-by-side",
  build: "build something together",
  talk: "just hang and talk",
};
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
  const { contactIds, placeName, placeAddress, placeId, placeKind, scheduledAt, durationMinutes, vibe, activityType, activityTitle } = req.body as {
    contactIds: number[];
    placeName?: string;
    placeAddress?: string;
    placeId?: string;
    placeKind?: "suggested" | "searched" | "home" | "custom";
    scheduledAt?: string;
    durationMinutes?: number;
    vibe?: "chill" | "catch_up" | "activity" | "celebration";
    activityType?: ActivityType;
    activityTitle?: string;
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
      activityType,
      activityTitle,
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
  const { placeName, placeAddress, placeId, placeKind, scheduledAt, durationMinutes, vibe, activityType, activityTitle, status } = req.body as Partial<{
    placeName: string;
    placeAddress: string;
    placeId: string;
    placeKind: "suggested" | "searched" | "home" | "custom";
    scheduledAt: string;
    durationMinutes: number;
    vibe: "chill" | "catch_up" | "activity" | "celebration";
    activityType: ActivityType;
    activityTitle: string;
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
  if (activityType !== undefined) patch.activityType = activityType;
  if (activityTitle !== undefined) patch.activityTitle = activityTitle;
  if (status !== undefined) {
    // Cancellation must go through POST /hangs/:id/cancel so cancelledBy /
    // cancelledAt / needsRebook get set atomically. Block sneaky PATCHes that
    // would leave a "cancelled" hang without the metadata the recover flow
    // depends on.
    if (status === "cancelled") {
      res.status(400).json({
        error: "Use POST /hangs/:id/cancel to cancel a hang.",
      });
      return;
    }
    patch.status = status;
  }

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

    // Activity-anchored invite. The lead is the *thing we're doing together*,
    // not "let's catch up" — male friendship maintenance reads as less
    // vulnerable when framed shoulder-to-shoulder around a concrete plan.
    // Only when activityType === "talk" do we let the model use a "just hang"
    // framing, and even then we steer away from the word "catch up".
    const activity: ActivityType = (hang.activityType as ActivityType | null) ?? "talk";
    const activityPhrase = ACTIVITY_PHRASE[activity];
    const activityLabel = hang.activityTitle?.trim() || activityPhrase;
    const isTalk = activity === "talk";

    // Map the wizard's vibe pill to an explicit tone directive so the
    // user-selected vibe actually changes the output (otherwise vibe was
    // only persisted on the row, never reflected in the generated text).
    const vibeTone: Record<string, string> = {
      chill: "Casual and unhurried. No urgency, no exclamation marks. Reads like a low-key text.",
      catch_up: "Warm but understated. A friendly nudge — never sappy, never 'miss you'.",
      activity: "Concrete and energetic. Lead hard with the plan; minimal small talk.",
      celebration: "Brighter and a little playful. One light flourish OK; no party-emoji overload.",
    };
    const toneLine = vibeTone[hang.vibe ?? "chill"] ?? vibeTone.chill;

    const prompt =
      `You are drafting a 1:1 SMS invite from ${hostName} to ${contact.name}.\n` +
      `LEAD with the shared activity, not the relationship. The whole point is to make this ` +
      `feel like a low-stakes, concrete plan, not a check-in.\n` +
      `Activity: ${activityLabel}${isTalk ? "" : ` (${activity.replace(/_/g, " ")})`}.\n` +
      `Tone (vibe = ${hang.vibe ?? "chill"}): ${toneLine}\n` +
      `Constraints:\n` +
      `- 2-3 short lines, max ~280 chars total.\n` +
      `- Warm and grounded. No "let's catch up", no "long time no see", no "miss you".\n` +
      `- ${isTalk ? "Pitch the hang as just hanging out — keep it casual, no emotional preamble." : `Open with the activity itself ("${activityLabel}"). Mention timing and place. The relational warmth is implied.`}\n` +
      `- If a shared detail genuinely fits the activity, you may reference it once. Don't force it.\n` +
      `- End with a clear, easy ask ("you in?" / "down?" / "works?").\n` +
      `Context: Days since last hangout: ${daysSince(contact.lastHangAt) ?? "unknown"}. ` +
      `Last hangout: ${lastPlace}, ${lastActivity}. ` +
      `Notes: ${contact.notes || "none"}. ` +
      `Family: ${contact.familyNotes || "none"}. ` +
      `Obsessions: ${(contact.obsessions ?? []).join(", ") || "none"}. ` +
      `Plan: ${hang.placeName || "somewhere good"} on ${dateStr}, ${hang.durationMinutes ?? 90} min.\n` +
      `Output the message text only. No preamble, no quotes, no emojis unless one is genuinely apt.`;

    let messageText = "";
    try {
      const message = await anthropic.messages.create({
        model: MODEL,
        max_tokens: 200,
        messages: [{ role: "user", content: prompt }],
      });
      messageText = message.content[0]?.type === "text" ? message.content[0].text : "";
    } catch {
      // Fallback if Claude is unreachable: still lead with the activity, not
      // a "catch up" framing.
      const firstName = contact.name.split(" ")[0];
      messageText = isTalk
        ? `Hey ${firstName} — free to hang at ${hang.placeName ?? "a good spot"} on ${dateStr}? Nothing fancy, just a hang.`
        : `Hey ${firstName} — thinking ${activityLabel} at ${hang.placeName ?? "a good spot"} on ${dateStr}. You in?`;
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

// POST /hangs/:id/cancel — soft cancel. Status flips to "cancelled" and the
// hang is flagged for the Recover flow. We deliberately do NOT delete the
// row; cancelled hangs feed into rebook prompts and the contact-card badge.
// Drift logic stays untouched: lastHangAt is only set on recap, so a cancel
// can never make a contact look more "fresh" than they actually are.
router.post("/hangs/:id/cancel", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const existing = await ownedHang(userId, id);
  if (!existing) {
    res.status(404).json({ error: "Hang not found" });
    return;
  }
  const { cancelledBy, reason } = req.body as {
    cancelledBy?: "host" | "attendee";
    reason?: string;
  };
  if (cancelledBy !== "host" && cancelledBy !== "attendee") {
    res.status(400).json({ error: "cancelledBy must be 'host' or 'attendee'" });
    return;
  }
  const [updated] = await db
    .update(hangs)
    .set({
      status: "cancelled",
      cancelledAt: new Date(),
      cancelledBy,
      cancelReason: reason ?? null,
      needsRebook: true,
      // A re-cancel after a snooze should clear the snooze so it shows up
      // again in the Recover surface immediately.
      rebookSnoozedUntil: null,
    })
    .where(eq(hangs.id, id))
    .returning();
  res.json(updated);
});

// POST /hangs/:id/recover — take a recovery action on a cancelled hang.
// Actions:
//   draft_message   → ask Claude for a no-fault rebook text (no DB write).
//   reschedule      → create a new draft hang inheriting activity + invitees,
//                     link it via rebookHangId, clear needsRebook on the old.
//   downgrade_async → mark the old as resolved by an async ritual placeholder.
//   snooze          → push needs-rebook surfacing out N weeks.
//   dismiss         → user explicitly clears the badge without rebooking.
router.post("/hangs/:id/recover", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const existing = await ownedHang(userId, id);
  if (!existing) {
    res.status(404).json({ error: "Hang not found" });
    return;
  }
  if (existing.status !== "cancelled") {
    res.status(400).json({ error: "Only cancelled hangs can be recovered" });
    return;
  }
  const { action, snoozeWeeks, scheduledAt } = req.body as {
    action?: "draft_message" | "reschedule" | "downgrade_async" | "snooze" | "dismiss";
    snoozeWeeks?: number;
    scheduledAt?: string;
  };
  if (!action) {
    res.status(400).json({ error: "action is required" });
    return;
  }

  const invitationRows = await db
    .select()
    .from(invitations)
    .where(eq(invitations.hangId, id));
  const contactIds = invitationRows.map((i) => i.contactId);
  const contactRows = contactIds.length
    ? await db.select().from(contacts).where(inArray(contacts.id, contactIds))
    : [];

  if (action === "draft_message") {
    const [host] = await db.select().from(users).where(eq(users.id, userId));
    const hostName = host?.name ?? "Tarik";
    const namesList = contactRows.map((c) => c.name.split(" ")[0]).join(" & ") || "your friend";
    const activity: ActivityType = (existing.activityType as ActivityType | null) ?? "talk";
    const activityLabel = existing.activityTitle?.trim() || ACTIVITY_PHRASE[activity];

    // No-fault tone: don't litigate why it didn't happen, just punt the
    // activity forward. This is what stops the cancel from feeling like a
    // friendship-debt event.
    const prompt =
      `Draft a single short SMS from ${hostName} to ${namesList} after a planned hang fell through.\n` +
      `Critical tone rules:\n` +
      `- NO blame, NO apology spiral, NO "sorry I had to bail". Treat the cancel as neutral life-stuff.\n` +
      `- DO NOT mention the cancellation or the original date. Skip "rain check", "make it up to you".\n` +
      `- Lead with re-pitching the activity in a fresh, casual frame: ${activityLabel}.\n` +
      `- 2 lines max. End with a soft, easy ask ("when's good?" / "this week or next?").\n` +
      `Original plan was: ${existing.placeName ?? "somewhere good"}, ${activityLabel}.\n` +
      `Output the message text only. No preamble, no quotes.`;

    let draftedMessage = "";
    try {
      const message = await anthropic.messages.create({
        model: MODEL,
        max_tokens: 200,
        messages: [{ role: "user", content: prompt }],
      });
      draftedMessage = message.content[0]?.type === "text" ? message.content[0].text : "";
    } catch {
      const firstName = contactRows[0]?.name.split(" ")[0] ?? "you";
      draftedMessage = `Hey ${firstName} — still want to ${activityLabel}. This week or next work better?`;
    }
    res.json({ action, draftedMessage, hang: existing });
    return;
  }

  if (action === "reschedule") {
    const [newHang] = await db
      .insert(hangs)
      .values({
        hostUserId: userId,
        placeName: existing.placeName,
        placeAddress: existing.placeAddress,
        placeId: existing.placeId,
        placeKind: existing.placeKind,
        scheduledAt: safeParseDate(scheduledAt),
        durationMinutes: existing.durationMinutes,
        vibe: existing.vibe,
        activityType: existing.activityType,
        activityTitle: existing.activityTitle,
        status: "draft",
      })
      .returning();
    for (const inv of invitationRows) {
      await db.insert(invitations).values({
        hangId: newHang.id,
        contactId: inv.contactId,
        rsvpToken: generateToken(),
        status: "drafted",
        channel: inv.channel,
      });
    }
    const [resolved] = await db
      .update(hangs)
      .set({ needsRebook: false, rebookHangId: newHang.id, rebookSnoozedUntil: null })
      .where(eq(hangs.id, id))
      .returning();
    res.json({ action, newHangId: newHang.id, hang: resolved });
    return;
  }

  if (action === "downgrade_async") {
    // Async ritual is a placeholder: clear needsRebook and let the user
    // handle the actual send-a-voice-memo flow elsewhere.
    const [resolved] = await db
      .update(hangs)
      .set({ needsRebook: false, rebookSnoozedUntil: null })
      .where(eq(hangs.id, id))
      .returning();
    res.json({ action, hang: resolved });
    return;
  }

  if (action === "snooze") {
    const weeks = Math.max(1, Math.min(snoozeWeeks ?? 2, 12));
    const until = new Date(Date.now() + weeks * 7 * 24 * 60 * 60 * 1000);
    const [updated] = await db
      .update(hangs)
      // needsRebook stays true so the row is still recoverable, but the
      // contact badge query masks it until rebookSnoozedUntil <= now.
      .set({ rebookSnoozedUntil: until })
      .where(eq(hangs.id, id))
      .returning();
    res.json({ action, snoozedUntil: until.toISOString(), hang: updated });
    return;
  }

  if (action === "dismiss") {
    const [resolved] = await db
      .update(hangs)
      .set({ needsRebook: false, rebookSnoozedUntil: null })
      .where(eq(hangs.id, id))
      .returning();
    res.json({ action, hang: resolved });
    return;
  }

  res.status(400).json({ error: `Unknown action: ${action}` });
});

router.post("/hangs/:id/recap", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const hang = await ownedHang(userId, id);
  if (!hang) {
    res.status(404).json({ error: "Hang not found" });
    return;
  }
  // Cancelled hangs are not recap-able. Recapping sets lastHangAt and grants
  // hall hours; allowing it would silently undo the no-fault cancel guarantee
  // (cancellations don't aggravate drift, but they also can't be retroactively
  // converted into a "we hung out" credit). Force the user through /recover.
  if (hang.status === "cancelled") {
    res.status(400).json({
      error: "Cannot recap a cancelled hang. Use /hangs/:id/recover instead.",
    });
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
