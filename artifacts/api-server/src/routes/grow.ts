import { Router, type IRouter } from "express";
import { anthropic } from "@workspace/integrations-anthropic-ai";
import { db } from "@workspace/db";
import {
  users,
  contacts,
  prospects,
  bridgeRequests,
  regularsPractices,
  regularsCheckins,
  audienceContacts,
} from "@workspace/db/schema";
import { eq, and, desc, inArray, sql } from "drizzle-orm";
import { requireAuth, getUserId } from "../lib/auth";

const router: IRouter = Router();

const MODEL = "claude-sonnet-4-6";

// ── Grow state ─────────────────────────────────────────────────────────────
router.get("/grow/state", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  res.json({
    growEnabled: user?.growEnabled ?? false,
    growCity: user?.growCity ?? null,
    growInterests: user?.growInterests ?? null,
    growOnboardedAt: user?.growOnboardedAt ?? null,
  });
});

router.patch("/grow/state", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { growEnabled, growCity, growInterests, markOnboarded } = req.body as {
    growEnabled?: boolean;
    growCity?: string;
    growInterests?: string[];
    markOnboarded?: boolean;
  };
  const update: Record<string, unknown> = {};
  if (growEnabled !== undefined) update.growEnabled = growEnabled;
  if (growCity !== undefined) update.growCity = growCity;
  if (growInterests !== undefined) update.growInterests = growInterests;
  if (markOnboarded) update.growOnboardedAt = new Date();
  if (Object.keys(update).length === 0) {
    const [current] = await db.select().from(users).where(eq(users.id, userId));
    res.json({
      growEnabled: current?.growEnabled,
      growCity: current?.growCity,
      growInterests: current?.growInterests,
      growOnboardedAt: current?.growOnboardedAt,
    });
    return;
  }
  const [updated] = await db
    .update(users)
    .set(update)
    .where(eq(users.id, userId))
    .returning();
  res.json({
    growEnabled: updated.growEnabled,
    growCity: updated.growCity,
    growInterests: updated.growInterests,
    growOnboardedAt: updated.growOnboardedAt,
  });
});

// ── Dashboard ──────────────────────────────────────────────────────────────
function nextOccurrence(
  dayOfWeek: number,
  timeOfDay: string,
): { label: string; at: Date } {
  const now = new Date();
  const todayDow = now.getDay();
  let delta = (dayOfWeek - todayDow + 7) % 7;
  const [hh = "00", mm = "00"] = timeOfDay.split(":");
  const target = new Date(now);
  target.setDate(now.getDate() + delta);
  target.setHours(parseInt(hh), parseInt(mm), 0, 0);
  if (delta === 0 && target.getTime() < now.getTime()) {
    target.setDate(target.getDate() + 7);
    delta = 7;
  }
  const dayName = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dayOfWeek];
  let label: string;
  if (delta === 0) label = `today at ${timeOfDay}`;
  else if (delta === 1) label = `tomorrow at ${timeOfDay}`;
  else label = `${dayName} at ${timeOfDay}`;
  return { label, at: target };
}

function nextOccurrenceLabel(dayOfWeek: number, timeOfDay: string): string {
  return nextOccurrence(dayOfWeek, timeOfDay).label;
}

router.get("/grow/dashboard", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const allProspects = await db
    .select()
    .from(prospects)
    .where(eq(prospects.userId, userId));
  const counts = { bridge: 0, regulars: 0, audience: 0, manual: 0 };
  const statusCounts = {
    audience: 0,
    prospect: 0,
    firstHangScheduled: 0,
    promoted: 0,
  };
  for (const p of allProspects) {
    if (p.status === "audience") statusCounts.audience++;
    else if (p.status === "prospect") statusCounts.prospect++;
    else if (p.status === "first_hang_scheduled") statusCounts.firstHangScheduled++;
    else if (p.status === "promoted") statusCounts.promoted++;
    if (p.status === "promoted" || p.status === "passed") continue;
    counts[p.source as keyof typeof counts]++;
  }
  const activeBridges = await db
    .select()
    .from(bridgeRequests)
    .where(
      and(
        eq(bridgeRequests.userId, userId),
        inArray(bridgeRequests.status, ["drafted", "sent"]),
      ),
    );
  const allPractices = await db
    .select()
    .from(regularsPractices)
    .where(
      and(eq(regularsPractices.userId, userId), eq(regularsPractices.active, true)),
    );
  let nextRegularsLabel: string | null = null;
  if (allPractices.length) {
    const upcoming = allPractices
      .map((p) => {
        const occ = nextOccurrence(p.dayOfWeek, p.timeOfDay);
        return { label: `${p.venueName} — ${occ.label}`, at: occ.at };
      })
      .sort((a, b) => a.at.getTime() - b.at.getTime());
    nextRegularsLabel = upcoming[0].label;
  }
  // "Recent" = audience contacts with a logged interaction in the last
  // 30 days (i.e. real replies/notes worth promoting), not the lifetime
  // import total.
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const audienceCount = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(audienceContacts)
    .where(
      and(
        eq(audienceContacts.userId, userId),
        sql`${audienceContacts.lastInteractionAt} is not null`,
        sql`${audienceContacts.lastInteractionAt} >= ${thirtyDaysAgo.toISOString()}`,
      ),
    );
  const recentAudienceCount = audienceCount[0]?.n ?? 0;
  // Checklist: "reviewed audience" = user has any audience contact on
  // file at all (import/manual add satisfies the step). Decoupled from
  // the recent-replies metric so the checklist isn't gated on activity
  // we may not have captured yet.
  const [audienceTotalRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(audienceContacts)
    .where(eq(audienceContacts.userId, userId));
  const totalAudienceCount = audienceTotalRow?.n ?? 0;

  const allBridges = await db
    .select()
    .from(bridgeRequests)
    .where(eq(bridgeRequests.userId, userId));
  res.json({
    prospectsBySource: counts,
    prospectsByStatus: statusCounts,
    activeBridgeRequests: activeBridges.length,
    nextRegularsLabel,
    recentAudienceCount,
    starterChecklist: {
      askedBridge: allBridges.length > 0,
      startedRegulars: allPractices.length > 0,
      reviewedAudience: totalAudienceCount > 0,
    },
  });
});

// ── Prospects ──────────────────────────────────────────────────────────────
async function decorateProspect(p: typeof prospects.$inferSelect) {
  let bridgeContactName: string | null = null;
  if (p.bridgeContactId) {
    const [c] = await db
      .select({ name: contacts.name })
      .from(contacts)
      .where(
        and(eq(contacts.id, p.bridgeContactId), eq(contacts.userId, p.userId)),
      );
    bridgeContactName = c?.name ?? null;
  }
  return { ...p, bridgeContactName };
}

router.get("/grow/prospects", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const rows = await db
    .select()
    .from(prospects)
    .where(eq(prospects.userId, userId))
    .orderBy(desc(prospects.createdAt));
  const decorated = await Promise.all(rows.map(decorateProspect));
  res.json(decorated);
});

router.post("/grow/prospects", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const body = req.body as {
    name: string;
    email?: string;
    phone?: string;
    city?: string;
    notes?: string;
    source?: "bridge" | "regulars" | "audience" | "manual";
    bridgeContactId?: number;
    bridgeRequestId?: number;
    regularsPracticeId?: number;
    audienceContactId?: number;
  };
  if (!body.name) {
    res.status(400).json({ error: "name is required" });
    return;
  }
  // Validate ownership of any referenced records to prevent IDOR.
  if (body.bridgeContactId) {
    const [c] = await db
      .select({ id: contacts.id })
      .from(contacts)
      .where(
        and(eq(contacts.id, body.bridgeContactId), eq(contacts.userId, userId)),
      );
    if (!c) {
      res.status(403).json({ error: "bridgeContactId not found" });
      return;
    }
  }
  if (body.bridgeRequestId) {
    const [b] = await db
      .select({ id: bridgeRequests.id })
      .from(bridgeRequests)
      .where(
        and(
          eq(bridgeRequests.id, body.bridgeRequestId),
          eq(bridgeRequests.userId, userId),
        ),
      );
    if (!b) {
      res.status(403).json({ error: "bridgeRequestId not found" });
      return;
    }
  }
  if (body.regularsPracticeId) {
    const [r] = await db
      .select({ id: regularsPractices.id })
      .from(regularsPractices)
      .where(
        and(
          eq(regularsPractices.id, body.regularsPracticeId),
          eq(regularsPractices.userId, userId),
        ),
      );
    if (!r) {
      res.status(403).json({ error: "regularsPracticeId not found" });
      return;
    }
  }
  if (body.audienceContactId) {
    const [a] = await db
      .select({ id: audienceContacts.id })
      .from(audienceContacts)
      .where(
        and(
          eq(audienceContacts.id, body.audienceContactId),
          eq(audienceContacts.userId, userId),
        ),
      );
    if (!a) {
      res.status(403).json({ error: "audienceContactId not found" });
      return;
    }
  }
  const [p] = await db
    .insert(prospects)
    .values({
      userId,
      name: body.name,
      email: body.email,
      phone: body.phone,
      city: body.city,
      notes: body.notes,
      source: body.source ?? "manual",
      bridgeContactId: body.bridgeContactId,
      bridgeRequestId: body.bridgeRequestId,
      regularsPracticeId: body.regularsPracticeId,
      audienceContactId: body.audienceContactId,
    })
    .returning();
  res.status(201).json(await decorateProspect(p));
});

router.get("/grow/prospects/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [p] = await db
    .select()
    .from(prospects)
    .where(and(eq(prospects.id, id), eq(prospects.userId, userId)));
  if (!p) {
    res.status(404).json({ error: "Prospect not found" });
    return;
  }
  res.json(await decorateProspect(p));
});

router.patch("/grow/prospects/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [existing] = await db
    .select()
    .from(prospects)
    .where(and(eq(prospects.id, id), eq(prospects.userId, userId)));
  if (!existing) {
    res.status(404).json({ error: "Prospect not found" });
    return;
  }
  const body = req.body as Partial<{
    name: string;
    email: string;
    phone: string;
    city: string;
    notes: string;
    status: "audience" | "prospect" | "first_hang_scheduled" | "promoted" | "passed";
  }>;
  const [updated] = await db
    .update(prospects)
    .set({
      name: body.name,
      email: body.email,
      phone: body.phone,
      city: body.city,
      notes: body.notes,
      status: body.status,
    })
    .where(and(eq(prospects.id, id), eq(prospects.userId, userId)))
    .returning();
  res.json(await decorateProspect(updated));
});

router.delete("/grow/prospects/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [existing] = await db
    .select()
    .from(prospects)
    .where(and(eq(prospects.id, id), eq(prospects.userId, userId)));
  if (!existing) {
    res.status(404).json({ error: "Prospect not found" });
    return;
  }
  await db.delete(prospects).where(and(eq(prospects.id, id), eq(prospects.userId, userId)));
  res.status(204).send();
});

router.post("/grow/prospects/:id/promote", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [p] = await db
    .select()
    .from(prospects)
    .where(and(eq(prospects.id, id), eq(prospects.userId, userId)));
  if (!p) {
    res.status(404).json({ error: "Prospect not found" });
    return;
  }
  // Idempotent: if this prospect was already promoted to a contact owned
  // by the same user, return that contact instead of inserting a duplicate.
  if (p.promotedToContactId) {
    const [existing] = await db
      .select()
      .from(contacts)
      .where(
        and(
          eq(contacts.id, p.promotedToContactId),
          eq(contacts.userId, userId),
        ),
      );
    if (existing) {
      res.json({
        prospect: await decorateProspect(p),
        contact: { ...existing, daysSinceLastHang: null },
      });
      return;
    }
  }
  const { tier } = (req.body ?? {}) as {
    tier?: "inner_5" | "sympathy_15" | "affinity_50" | "unranked";
  };
  // Build a richer howWeMet string preserving source attribution.
  let howWeMet: string | undefined;
  if (p.source === "bridge") {
    let viaName: string | null = null;
    if (p.bridgeContactId) {
      const [c] = await db
        .select({ name: contacts.name })
        .from(contacts)
        .where(
          and(eq(contacts.id, p.bridgeContactId), eq(contacts.userId, userId)),
        );
      viaName = c?.name ?? null;
    }
    howWeMet = viaName ? `Bridge intro by ${viaName}` : "Bridge intro";
  } else if (p.source === "regulars") {
    let venue: string | null = null;
    if (p.regularsPracticeId) {
      const [pr] = await db
        .select({ venueName: regularsPractices.venueName })
        .from(regularsPractices)
        .where(
          and(
            eq(regularsPractices.id, p.regularsPracticeId),
            eq(regularsPractices.userId, userId),
          ),
        );
      venue = pr?.venueName ?? null;
    }
    howWeMet = venue ? `Became a regular at ${venue}` : "Regulars practice";
  } else if (p.source === "audience") {
    let kind: string | null = null;
    if (p.audienceContactId) {
      const [a] = await db
        .select({ kind: audienceContacts.kind })
        .from(audienceContacts)
        .where(
          and(
            eq(audienceContacts.id, p.audienceContactId),
            eq(audienceContacts.userId, userId),
          ),
        );
      kind = a?.kind ?? null;
    }
    howWeMet = kind ? `From the ${kind} audience` : "From audience";
  }
  const [contact] = await db
    .insert(contacts)
    .values({
      userId,
      name: p.name,
      email: p.email ?? undefined,
      phone: p.phone ?? undefined,
      city: p.city ?? undefined,
      notes: p.notes ?? undefined,
      tier: tier ?? "affinity_50",
      locality: "local",
      howWeMet,
    })
    .returning();
  const [updated] = await db
    .update(prospects)
    .set({ status: "promoted", promotedToContactId: contact.id })
    .where(and(eq(prospects.id, id), eq(prospects.userId, userId)))
    .returning();
  res.json({
    prospect: await decorateProspect(updated),
    contact: { ...contact, daysSinceLastHang: null },
  });
});

// ── Bridge requests ────────────────────────────────────────────────────────
async function decorateBridge(b: typeof bridgeRequests.$inferSelect) {
  const [c] = await db
    .select({ name: contacts.name, phone: contacts.phone })
    .from(contacts)
    .where(eq(contacts.id, b.contactId));
  return {
    ...b,
    contactName: c?.name ?? null,
    contactPhone: c?.phone ?? null,
  };
}

router.get("/grow/bridge-requests", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const rows = await db
    .select()
    .from(bridgeRequests)
    .where(eq(bridgeRequests.userId, userId))
    .orderBy(desc(bridgeRequests.createdAt));
  res.json(await Promise.all(rows.map(decorateBridge)));
});

async function draftBridgeMessage(
  hostName: string,
  contactName: string,
  city: string,
  context: {
    howWeMet?: string | null;
    obsessions?: string[] | null;
    interests?: string[] | null;
  } = {},
): Promise<string> {
  try {
    const contextLines: string[] = [];
    if (context.howWeMet) {
      contextLines.push(
        `Relationship context (how ${hostName} knows ${contactName}): ${context.howWeMet}`,
      );
    }
    if (context.obsessions?.length) {
      contextLines.push(
        `${contactName}'s known interests/obsessions: ${context.obsessions.join(", ")}`,
      );
    }
    if (context.interests?.length) {
      contextLines.push(
        `${hostName}'s interests (use to find common ground): ${context.interests.join(", ")}`,
      );
    }
    const personalization =
      contextLines.length > 0
        ? `\n\nUse this to make the message feel personal (do not list these facts verbatim, weave them in naturally if helpful):\n${contextLines.join("\n")}`
        : "";
    const prompt =
      `Write a brief, warm SMS from ${hostName} to ${contactName}. ` +
      `${hostName} is trying to build a friend circle in ${city} and wants to ask if ${contactName} knows anyone there worth meeting. ` +
      `Constraints: 2-3 short lines, conversational, not corny. ` +
      `Acknowledge it's a small ask. End with the specific question. No subject line, no signature.` +
      personalization;
    const msg = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 220,
      messages: [{ role: "user", content: prompt }],
    });
    const block = msg.content[0];
    if (block && block.type === "text") return block.text.trim();
  } catch (err) {
    console.error("draftBridgeMessage failed", err);
  }
  return `Hey ${contactName} — I'm trying to build more of a circle here in ${city}. Long shot, but: anyone you know there I should meet? No pressure either way.`;
}

router.post("/grow/bridge-requests", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { contactId, city, autoDraft } = req.body as {
    contactId: number;
    city: string;
    autoDraft?: boolean;
  };
  if (!contactId || !city) {
    res.status(400).json({ error: "contactId and city are required" });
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
  let messageText: string | undefined;
  if (autoDraft) {
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    messageText = await draftBridgeMessage(
      user?.name ?? "I",
      contact.name,
      city,
      {
        howWeMet: contact.howWeMet,
        obsessions: contact.obsessions,
        interests: user?.growInterests,
      },
    );
  }
  const [b] = await db
    .insert(bridgeRequests)
    .values({ userId, contactId, city, messageText })
    .returning();
  res.status(201).json(await decorateBridge(b));
});

router.patch("/grow/bridge-requests/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [existing] = await db
    .select()
    .from(bridgeRequests)
    .where(and(eq(bridgeRequests.id, id), eq(bridgeRequests.userId, userId)));
  if (!existing) {
    res.status(404).json({ error: "Bridge request not found" });
    return;
  }
  const body = req.body as Partial<{
    messageText: string;
    status: "drafted" | "sent" | "replied" | "no_reply" | "closed";
    replyText: string;
  }>;
  const update: Record<string, unknown> = {};
  if (body.messageText !== undefined) update.messageText = body.messageText;
  if (body.status !== undefined) {
    update.status = body.status;
    if (body.status === "sent" && !existing.sentAt) update.sentAt = new Date();
    if (body.status === "replied" && !existing.repliedAt)
      update.repliedAt = new Date();
  }
  if (body.replyText !== undefined) update.replyText = body.replyText;
  if (Object.keys(update).length === 0) {
    res.json(await decorateBridge(existing));
    return;
  }
  const [updated] = await db
    .update(bridgeRequests)
    .set(update)
    .where(and(eq(bridgeRequests.id, id), eq(bridgeRequests.userId, userId)))
    .returning();
  res.json(await decorateBridge(updated));
});

router.get("/grow/bridge-requests/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [row] = await db
    .select()
    .from(bridgeRequests)
    .where(and(eq(bridgeRequests.id, id), eq(bridgeRequests.userId, userId)));
  if (!row) {
    res.status(404).json({ error: "Bridge request not found" });
    return;
  }
  res.json(await decorateBridge(row));
});

router.post("/grow/bridge-requests/:id/draft", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [existing] = await db
    .select()
    .from(bridgeRequests)
    .where(and(eq(bridgeRequests.id, id), eq(bridgeRequests.userId, userId)));
  if (!existing) {
    res.status(404).json({ error: "Bridge request not found" });
    return;
  }
  const [contact] = await db
    .select()
    .from(contacts)
    .where(
      and(eq(contacts.id, existing.contactId), eq(contacts.userId, userId)),
    );
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  const messageText = await draftBridgeMessage(
    user?.name ?? "I",
    contact?.name ?? "friend",
    existing.city,
    {
      howWeMet: contact?.howWeMet,
      obsessions: contact?.obsessions,
      interests: user?.growInterests,
    },
  );
  const [updated] = await db
    .update(bridgeRequests)
    .set({ messageText })
    .where(and(eq(bridgeRequests.id, id), eq(bridgeRequests.userId, userId)))
    .returning();
  res.json(await decorateBridge(updated));
});

// ── Regulars practices ─────────────────────────────────────────────────────
function decoratePractice(p: typeof regularsPractices.$inferSelect) {
  const now = new Date();
  const todayDow = now.getDay();
  let delta = (p.dayOfWeek - todayDow + 7) % 7;
  const [hh = "00", mm = "00"] = p.timeOfDay.split(":");
  const target = new Date(now);
  target.setDate(now.getDate() + delta);
  target.setHours(parseInt(hh), parseInt(mm), 0, 0);
  if (delta === 0 && target.getTime() < now.getTime()) {
    target.setDate(target.getDate() + 7);
  }
  return { ...p, nextOccurrence: target.toISOString() };
}

router.get("/grow/regulars", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const rows = await db
    .select()
    .from(regularsPractices)
    .where(eq(regularsPractices.userId, userId))
    .orderBy(desc(regularsPractices.createdAt));
  res.json(rows.map(decoratePractice));
});

router.post("/grow/regulars", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { venueName, venueAddress, dayOfWeek, timeOfDay, notes } = req.body as {
    venueName: string;
    venueAddress?: string;
    dayOfWeek: number;
    timeOfDay: string;
    notes?: string;
  };
  if (!venueName || dayOfWeek === undefined || !timeOfDay) {
    res.status(400).json({ error: "venueName, dayOfWeek, timeOfDay required" });
    return;
  }
  if (
    !Number.isInteger(dayOfWeek) ||
    dayOfWeek < 0 ||
    dayOfWeek > 6
  ) {
    res.status(400).json({ error: "dayOfWeek must be an integer 0-6 (Sun-Sat)" });
    return;
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(timeOfDay)) {
    res.status(400).json({ error: "timeOfDay must be HH:MM (24h)" });
    return;
  }
  const [p] = await db
    .insert(regularsPractices)
    .values({ userId, venueName, venueAddress, dayOfWeek, timeOfDay, notes })
    .returning();
  res.status(201).json(decoratePractice(p));
});

router.delete("/grow/regulars/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [existing] = await db
    .select()
    .from(regularsPractices)
    .where(
      and(eq(regularsPractices.id, id), eq(regularsPractices.userId, userId)),
    );
  if (!existing) {
    res.status(404).json({ error: "Practice not found" });
    return;
  }
  // Remove dependent check-ins first to avoid FK restriction errors.
  await db
    .delete(regularsCheckins)
    .where(
      and(
        eq(regularsCheckins.userId, userId),
        eq(regularsCheckins.practiceId, id),
      ),
    );
  await db.delete(regularsPractices).where(eq(regularsPractices.id, id));
  res.status(204).send();
});

router.post("/grow/regulars/:id/checkin", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const practiceId = parseInt(String(req.params.id));
  const [practice] = await db
    .select()
    .from(regularsPractices)
    .where(
      and(
        eq(regularsPractices.id, practiceId),
        eq(regularsPractices.userId, userId),
      ),
    );
  if (!practice) {
    res.status(404).json({ error: "Practice not found" });
    return;
  }
  const { namesRecognized, note } = req.body as {
    namesRecognized?: string[];
    note?: string;
  };
  const [checkin] = await db
    .insert(regularsCheckins)
    .values({ userId, practiceId, namesRecognized, note })
    .returning();

  // Auto-create candidate prospects for any name recognized 3+ times
  // and not already a prospect or contact.
  const created: Array<typeof prospects.$inferSelect> = [];
  if (namesRecognized?.length) {
    const allCheckins = await db
      .select()
      .from(regularsCheckins)
      .where(
        and(
          eq(regularsCheckins.userId, userId),
          eq(regularsCheckins.practiceId, practiceId),
        ),
      );
    const counts = new Map<string, number>();
    for (const c of allCheckins) {
      for (const n of c.namesRecognized ?? []) {
        const k = n.trim().toLowerCase();
        if (!k) continue;
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }
    const existingProspects = await db
      .select({ name: prospects.name })
      .from(prospects)
      .where(eq(prospects.userId, userId));
    const existingContactsRows = await db
      .select({ name: contacts.name })
      .from(contacts)
      .where(eq(contacts.userId, userId));
    const known = new Set(
      [
        ...existingProspects.map((r) => r.name.toLowerCase()),
        ...existingContactsRows.map((r) => r.name.toLowerCase()),
      ],
    );
    for (const name of namesRecognized) {
      const key = name.trim().toLowerCase();
      if (!key) continue;
      if (known.has(key)) continue;
      if ((counts.get(key) ?? 0) < 3) continue;
      const [p] = await db
        .insert(prospects)
        .values({
          userId,
          name: name.trim(),
          source: "regulars",
          regularsPracticeId: practiceId,
          notes: `Recognized ${counts.get(key)}× at ${practice.venueName}`,
        })
        .returning();
      created.push(p);
      known.add(key);
    }
  }
  res.status(201).json({ checkin, candidateProspectsCreated: created });
});

router.get("/grow/regulars/:id/checkins", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const rows = await db
    .select()
    .from(regularsCheckins)
    .where(
      and(
        eq(regularsCheckins.userId, userId),
        eq(regularsCheckins.practiceId, id),
      ),
    )
    .orderBy(desc(regularsCheckins.occurredAt));
  res.json(rows);
});

// ── Audience contacts ──────────────────────────────────────────────────────
router.get("/grow/audience", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const city = typeof req.query.city === "string" ? req.query.city.trim() : "";
  const sort = req.query.sort === "recent" ? "recent" : "imported";
  const kindParam = typeof req.query.kind === "string" ? req.query.kind : "";
  const kinds = kindParam
    ? (kindParam.split(",").filter((k) =>
        ["newsletter", "radio", "podcast", "other"].includes(k),
      ) as Array<"newsletter" | "radio" | "podcast" | "other">)
    : [];

  const conditions = [eq(audienceContacts.userId, userId)];
  if (city) {
    // Case-insensitive locality match.
    conditions.push(sql`lower(${audienceContacts.city}) = lower(${city})`);
  }
  if (kinds.length) {
    conditions.push(inArray(audienceContacts.kind, kinds));
  }

  const orderBy =
    sort === "recent"
      ? sql`coalesce(${audienceContacts.lastInteractionAt}, ${audienceContacts.createdAt}) desc`
      : desc(audienceContacts.createdAt);

  const rows = await db
    .select()
    .from(audienceContacts)
    .where(and(...conditions))
    .orderBy(orderBy);
  res.json(rows);
});

router.post("/grow/audience/import", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { kind, contacts: incoming } = req.body as {
    kind: "newsletter" | "radio" | "podcast" | "other";
    contacts: Array<{
      name?: string;
      email?: string;
      city?: string;
      note?: string;
      lastInteractionAt?: string;
    }>;
  };
  const ALLOWED_KINDS = ["newsletter", "radio", "podcast", "other"] as const;
  if (!kind || !ALLOWED_KINDS.includes(kind as typeof ALLOWED_KINDS[number])) {
    res.status(400).json({
      error: `kind must be one of: ${ALLOWED_KINDS.join(", ")}`,
    });
    return;
  }
  if (!Array.isArray(incoming)) {
    res.status(400).json({ error: "contacts must be an array" });
    return;
  }
  const existing = await db
    .select()
    .from(audienceContacts)
    .where(eq(audienceContacts.userId, userId));
  const existingEmails = new Set(
    existing.map((e) => e.email?.toLowerCase()).filter(Boolean) as string[],
  );
  const seenInBatch = new Set<string>();
  const toInsert = incoming
    .filter((c) => c.name || c.email)
    .filter((c) => {
      const e = c.email?.toLowerCase();
      if (e && existingEmails.has(e)) return false;
      if (e) {
        if (seenInBatch.has(e)) return false;
        seenInBatch.add(e);
      }
      return true;
    })
    .map((c) => ({
      userId,
      kind,
      name: c.name,
      email: c.email,
      city: c.city,
      note: c.note,
      lastInteractionAt: c.lastInteractionAt ? new Date(c.lastInteractionAt) : undefined,
    }));
  if (!toInsert.length) {
    res.json({ imported: 0, skipped: incoming.length });
    return;
  }
  const inserted = await db.insert(audienceContacts).values(toInsert).returning();
  res.json({
    imported: inserted.length,
    skipped: incoming.length - inserted.length,
  });
});

router.post("/grow/audience/:id/promote", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  // Optional one-tap audience → contact path. When `toContact=true`, we
  // promote audience → prospect → contact in a single call.
  const toContact = req.query.toContact === "true" || req.body?.toContact === true;
  const tier =
    (req.body?.tier as
      | "inner_5"
      | "sympathy_15"
      | "affinity_50"
      | "unranked"
      | undefined) ?? "affinity_50";

  const [a] = await db
    .select()
    .from(audienceContacts)
    .where(
      and(eq(audienceContacts.id, id), eq(audienceContacts.userId, userId)),
    );
  if (!a) {
    res.status(404).json({ error: "Audience contact not found" });
    return;
  }

  let prospect: typeof prospects.$inferSelect | undefined;
  if (a.promotedToProspectId) {
    const [existing] = await db
      .select()
      .from(prospects)
      .where(
        and(
          eq(prospects.id, a.promotedToProspectId),
          eq(prospects.userId, userId),
        ),
      );
    prospect = existing;
  }
  if (!prospect) {
    const [p] = await db
      .insert(prospects)
      .values({
        userId,
        name: a.name ?? a.email ?? "Audience contact",
        email: a.email,
        city: a.city,
        notes: a.note,
        source: "audience",
        audienceContactId: a.id,
      })
      .returning();
    prospect = p;
    await db
      .update(audienceContacts)
      .set({ promotedToProspectId: p.id })
      .where(and(eq(audienceContacts.id, a.id), eq(audienceContacts.userId, userId)));
  }

  if (!toContact) {
    res.json(await decorateProspect(prospect));
    return;
  }

  // Already promoted to a contact?
  if (prospect.promotedToContactId) {
    const [c] = await db
      .select()
      .from(contacts)
      .where(
        and(
          eq(contacts.id, prospect.promotedToContactId),
          eq(contacts.userId, userId),
        ),
      );
    if (c) {
      res.json({
        prospect: await decorateProspect(prospect),
        contact: { ...c, daysSinceLastHang: null },
      });
      return;
    }
  }

  const [contact] = await db
    .insert(contacts)
    .values({
      userId,
      name: prospect.name,
      email: prospect.email ?? undefined,
      city: prospect.city ?? undefined,
      notes: prospect.notes ?? undefined,
      tier,
      locality: "local",
      howWeMet: a.kind ? `From the ${a.kind} audience` : "From audience",
    })
    .returning();
  const [updatedProspect] = await db
    .update(prospects)
    .set({ status: "promoted", promotedToContactId: contact.id })
    .where(and(eq(prospects.id, prospect.id), eq(prospects.userId, userId)))
    .returning();
  res.json({
    prospect: await decorateProspect(updatedProspect),
    contact: { ...contact, daysSinceLastHang: null },
  });
});

export default router;
