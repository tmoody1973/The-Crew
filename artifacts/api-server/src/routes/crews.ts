import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  contacts,
  crewStandings,
  crewMembers,
  crewSessions,
  crewMessages,
  crewMessageReads,
  crewThreadReads,
  hangs,
  invitations,
  hangLogs,
} from "@workspace/db/schema";
import { eq, and, desc, inArray, gt, sql } from "drizzle-orm";
import { requireAuth, getUserId } from "../lib/auth";

const router: IRouter = Router();

const CADENCE_DAYS: Record<string, number> = {
  weekly: 7,
  biweekly: 14,
  monthly: 30,
  ad_hoc: 0,
};

async function ownedCrew(userId: number, crewId: number) {
  const [crew] = await db
    .select()
    .from(crewStandings)
    .where(and(eq(crewStandings.id, crewId), eq(crewStandings.userId, userId)));
  return crew ?? null;
}

async function enrichMembers(crewId: number) {
  const members = await db
    .select({
      id: crewMembers.id,
      crewId: crewMembers.crewId,
      contactId: crewMembers.contactId,
      contactName: contacts.name,
      isHostEligible: crewMembers.isHostEligible,
      hostOrder: crewMembers.hostOrder,
      pausedAt: crewMembers.pausedAt,
      createdAt: crewMembers.createdAt,
    })
    .from(crewMembers)
    .innerJoin(contacts, eq(contacts.id, crewMembers.contactId))
    .where(eq(crewMembers.crewId, crewId))
    .orderBy(crewMembers.hostOrder, crewMembers.createdAt);
  return members;
}

async function enrichSessions(crewId: number, limit = 10) {
  const sessions = await db
    .select({
      id: crewSessions.id,
      crewId: crewSessions.crewId,
      hangId: crewSessions.hangId,
      hostContactId: crewSessions.hostContactId,
      hostContactName: contacts.name,
      scheduledFor: crewSessions.scheduledFor,
      status: crewSessions.status,
      note: crewSessions.note,
      attendeeContactIds: crewSessions.attendeeContactIds,
      createdAt: crewSessions.createdAt,
    })
    .from(crewSessions)
    .leftJoin(contacts, eq(contacts.id, crewSessions.hostContactId))
    .where(eq(crewSessions.crewId, crewId))
    .orderBy(desc(crewSessions.createdAt))
    .limit(limit);
  return sessions;
}

function computeNextSession(
  crew: typeof crewStandings.$inferSelect,
  sessions: Awaited<ReturnType<typeof enrichSessions>>,
  members: Awaited<ReturnType<typeof enrichMembers>>,
) {
  const cadenceDays = CADENCE_DAYS[crew.cadence] ?? 30;

  // Suggested date: last completed/scheduled session date + cadence, or now + cadence
  let suggestedDate: Date | null = null;
  if (cadenceDays > 0) {
    const lastSession = sessions.find(
      (s) => s.status === "completed" || s.status === "scheduled",
    );
    const baseDate = lastSession?.scheduledFor
      ? new Date(lastSession.scheduledFor)
      : new Date();
    suggestedDate = new Date(baseDate.getTime() + cadenceDays * 24 * 60 * 60 * 1000);
  }

  // Proposed host: next eligible, non-paused member in hostOrder sequence
  const eligible = members.filter((m) => m.isHostEligible && !m.pausedAt);
  const lastHostId = sessions.find((s) => s.status === "completed")?.hostContactId;
  let proposedHost: (typeof eligible)[0] | undefined;
  if (crew.hostPolicy === "rotating" && eligible.length > 0) {
    if (lastHostId) {
      const lastIdx = eligible.findIndex((m) => m.contactId === lastHostId);
      proposedHost = eligible[(lastIdx + 1) % eligible.length];
    } else {
      proposedHost = eligible[0];
    }
  }

  return {
    suggestedDate,
    proposedHostContactId: proposedHost?.contactId ?? null,
    proposedHostContactName: proposedHost?.contactName ?? null,
    cadenceDays,
  };
}

async function unreadCount(crewId: number, userId: number): Promise<number> {
  const [readRow] = await db
    .select()
    .from(crewThreadReads)
    .where(
      and(
        eq(crewThreadReads.crewId, crewId),
        eq(crewThreadReads.userId, userId),
      ),
    );
  const lastReadAt = readRow?.lastReadAt ?? new Date(0);
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(crewMessages)
    .where(
      and(
        eq(crewMessages.crewId, crewId),
        gt(crewMessages.createdAt, lastReadAt),
      ),
    );
  return Number(count ?? 0);
}

// GET /crews
router.get("/crews", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const crews = await db
    .select()
    .from(crewStandings)
    .where(eq(crewStandings.userId, userId))
    .orderBy(desc(crewStandings.createdAt));
  const result = await Promise.all(
    crews.map(async (crew) => ({
      ...crew,
      members: await enrichMembers(crew.id),
      unreadMessageCount: await unreadCount(crew.id, userId),
    })),
  );
  res.json(result);
});

// POST /crews
router.post("/crews", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const {
    name,
    cadence = "monthly",
    defaultActivityType,
    defaultActivityTitle,
    defaultVenueName,
    defaultVenueAddress,
    defaultPlaceId,
    hostPolicy = "rotating",
    contactIds = [],
  } = req.body as {
    name: string;
    cadence?: string;
    defaultActivityType?: string;
    defaultActivityTitle?: string;
    defaultVenueName?: string;
    defaultVenueAddress?: string;
    defaultPlaceId?: string;
    hostPolicy?: string;
    contactIds?: number[];
  };

  if (!name?.trim()) {
    res.status(400).json({ error: "name is required" });
    return;
  }

  const [crew] = await db
    .insert(crewStandings)
    .values({
      userId,
      name: name.trim(),
      cadence: cadence as typeof crewStandings.$inferInsert["cadence"],
      defaultActivityType: defaultActivityType as typeof crewStandings.$inferInsert["defaultActivityType"] | undefined,
      defaultActivityTitle,
      defaultVenueName,
      defaultVenueAddress,
      defaultPlaceId,
      hostPolicy: hostPolicy as typeof crewStandings.$inferInsert["hostPolicy"],
    })
    .returning();

  if (!crew) {
    res.status(500).json({ error: "Failed to create crew" });
    return;
  }

  // Add initial members in order
  if (contactIds.length > 0) {
    await db.insert(crewMembers).values(
      contactIds.map((contactId, idx) => ({
        crewId: crew.id,
        contactId,
        hostOrder: idx,
      })),
    );
  }

  const members = await enrichMembers(crew.id);
  res.status(201).json({ ...crew, members });
});

// GET /crews/:id
router.get("/crews/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const crew = await ownedCrew(userId, id);
  if (!crew) {
    res.status(404).json({ error: "Crew not found" });
    return;
  }
  const [members, sessions] = await Promise.all([
    enrichMembers(crew.id),
    enrichSessions(crew.id),
  ]);
  const nextSession = computeNextSession(crew, sessions, members);
  res.json({ ...crew, members, sessions, nextSession });
});

// PATCH /crews/:id
router.patch("/crews/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const crew = await ownedCrew(userId, id);
  if (!crew) {
    res.status(404).json({ error: "Crew not found" });
    return;
  }
  const {
    name,
    cadence,
    defaultActivityType,
    defaultActivityTitle,
    defaultVenueName,
    defaultVenueAddress,
    defaultPlaceId,
    hostPolicy,
  } = req.body as Partial<{
    name: string;
    cadence: string;
    defaultActivityType: string;
    defaultActivityTitle: string;
    defaultVenueName: string;
    defaultVenueAddress: string;
    defaultPlaceId: string;
    hostPolicy: string;
  }>;

  const patch: Partial<typeof crewStandings.$inferInsert> = {};
  if (name !== undefined) patch.name = name.trim();
  if (cadence !== undefined) patch.cadence = cadence as typeof crewStandings.$inferInsert["cadence"];
  if (defaultActivityType !== undefined) patch.defaultActivityType = defaultActivityType as typeof crewStandings.$inferInsert["defaultActivityType"];
  if (defaultActivityTitle !== undefined) patch.defaultActivityTitle = defaultActivityTitle;
  if (defaultVenueName !== undefined) patch.defaultVenueName = defaultVenueName;
  if (defaultVenueAddress !== undefined) patch.defaultVenueAddress = defaultVenueAddress;
  if (defaultPlaceId !== undefined) patch.defaultPlaceId = defaultPlaceId;
  if (hostPolicy !== undefined) patch.hostPolicy = hostPolicy as typeof crewStandings.$inferInsert["hostPolicy"];

  const [updated] = await db
    .update(crewStandings)
    .set(patch)
    .where(eq(crewStandings.id, id))
    .returning();

  const members = await enrichMembers(id);
  res.json({ ...updated, members });
});

// DELETE /crews/:id
router.delete("/crews/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const crew = await ownedCrew(userId, id);
  if (!crew) {
    res.status(404).json({ error: "Crew not found" });
    return;
  }
  const crewMsgIds = await db
    .select({ id: crewMessages.id })
    .from(crewMessages)
    .where(eq(crewMessages.crewId, id));
  if (crewMsgIds.length) {
    await db
      .delete(crewMessageReads)
      .where(
        inArray(
          crewMessageReads.messageId,
          crewMsgIds.map((m) => m.id),
        ),
      );
  }
  await db.delete(crewMessages).where(eq(crewMessages.crewId, id));
  await db.delete(crewThreadReads).where(eq(crewThreadReads.crewId, id));
  await db.delete(crewSessions).where(eq(crewSessions.crewId, id));
  await db.delete(crewMembers).where(eq(crewMembers.crewId, id));
  await db.delete(crewStandings).where(eq(crewStandings.id, id));
  res.status(204).send();
});

// POST /crews/:id/members
router.post("/crews/:id/members", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const crew = await ownedCrew(userId, id);
  if (!crew) {
    res.status(404).json({ error: "Crew not found" });
    return;
  }
  const { contactId, isHostEligible = true } = req.body as {
    contactId: number;
    isHostEligible?: boolean;
  };
  if (!contactId) {
    res.status(400).json({ error: "contactId is required" });
    return;
  }

  // Assign hostOrder = current max + 1
  const existingMembers = await db
    .select()
    .from(crewMembers)
    .where(eq(crewMembers.crewId, id));
  const maxOrder = existingMembers.reduce((max, m) => Math.max(max, m.hostOrder), -1);

  const [member] = await db
    .insert(crewMembers)
    .values({ crewId: id, contactId, isHostEligible, hostOrder: maxOrder + 1 })
    .returning();

  const [contact] = await db.select().from(contacts).where(eq(contacts.id, contactId));
  res.status(201).json({ ...member, contactName: contact?.name ?? "" });
});

// PATCH /crews/:id/members/:memberId
router.patch("/crews/:id/members/:memberId", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const memberId = parseInt(String(req.params.memberId));
  const crew = await ownedCrew(userId, id);
  if (!crew) {
    res.status(404).json({ error: "Crew not found" });
    return;
  }
  const { isHostEligible, paused } = req.body as {
    isHostEligible?: boolean;
    paused?: boolean;
  };
  const patch: Partial<typeof crewMembers.$inferInsert> = {};
  if (isHostEligible !== undefined) patch.isHostEligible = isHostEligible;
  if (paused !== undefined) patch.pausedAt = paused ? new Date() : null;

  const [updated] = await db
    .update(crewMembers)
    .set(patch)
    .where(and(eq(crewMembers.id, memberId), eq(crewMembers.crewId, id)))
    .returning();

  const [contact] = await db.select().from(contacts).where(eq(contacts.id, updated.contactId));
  res.json({ ...updated, contactName: contact?.name ?? "" });
});

// DELETE /crews/:id/members/:memberId
router.delete("/crews/:id/members/:memberId", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const memberId = parseInt(String(req.params.memberId));
  const crew = await ownedCrew(userId, id);
  if (!crew) {
    res.status(404).json({ error: "Crew not found" });
    return;
  }
  await db
    .delete(crewMembers)
    .where(and(eq(crewMembers.id, memberId), eq(crewMembers.crewId, id)));
  res.status(204).send();
});

// GET /crews/:id/next-session
router.get("/crews/:id/next-session", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const crew = await ownedCrew(userId, id);
  if (!crew) {
    res.status(404).json({ error: "Crew not found" });
    return;
  }
  const [members, sessions] = await Promise.all([
    enrichMembers(crew.id),
    enrichSessions(crew.id),
  ]);
  res.json(computeNextSession(crew, sessions, members));
});

// GET /crews/:id/sessions
router.get("/crews/:id/sessions", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const crew = await ownedCrew(userId, id);
  if (!crew) {
    res.status(404).json({ error: "Crew not found" });
    return;
  }
  const sessions = await enrichSessions(crew.id, 50);
  res.json(sessions);
});

// POST /crews/:id/sessions — schedule next session, creates a hang
router.post("/crews/:id/sessions", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const crew = await ownedCrew(userId, id);
  if (!crew) {
    res.status(404).json({ error: "Crew not found" });
    return;
  }
  const { hostContactId, scheduledFor, durationMinutes = 90 } = req.body as {
    hostContactId?: number;
    scheduledFor: string;
    durationMinutes?: number;
  };

  if (!scheduledFor) {
    res.status(400).json({ error: "scheduledFor is required" });
    return;
  }

  // Gather active crew member contact IDs for the hang
  const members = await enrichMembers(crew.id);
  const activeMembers = members.filter((m) => !m.pausedAt);
  const contactIds = activeMembers.map((m) => m.contactId);

  // Create the hang with crew defaults
  const [hang] = await db
    .insert(hangs)
    .values({
      hostUserId: userId,
      placeName: crew.defaultVenueName ?? undefined,
      placeAddress: crew.defaultVenueAddress ?? undefined,
      placeId: crew.defaultPlaceId ?? undefined,
      placeKind: crew.defaultPlaceId ? "suggested" : "custom",
      scheduledAt: new Date(scheduledFor),
      durationMinutes,
      activityType: crew.defaultActivityType ?? "talk",
      activityTitle: crew.defaultActivityTitle ?? undefined,
      status: "draft",
    })
    .returning();

  if (!hang) {
    res.status(500).json({ error: "Failed to create hang" });
    return;
  }

  // Create invitations for each active member
  if (contactIds.length > 0) {
    const crypto = await import("node:crypto");
    await db.insert(invitations).values(
      contactIds.map((contactId) => ({
        hangId: hang.id,
        contactId,
        rsvpToken: crypto.randomUUID(),
      })),
    );
  }

  // Create the crew session linked to the hang
  const [session] = await db
    .insert(crewSessions)
    .values({
      crewId: id,
      hangId: hang.id,
      hostContactId: hostContactId ?? null,
      scheduledFor: new Date(scheduledFor),
      status: "scheduled",
    })
    .returning();

  const [contact] = hostContactId
    ? await db.select().from(contacts).where(eq(contacts.id, hostContactId))
    : [undefined];

  res.status(201).json({
    session: { ...session, hostContactName: contact?.name ?? null },
    hangId: hang.id,
  });
});

// POST /crews/:id/sessions/:sessionId/complete
router.post("/crews/:id/sessions/:sessionId/complete", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const sessionId = parseInt(String(req.params.sessionId));
  const crew = await ownedCrew(userId, id);
  if (!crew) {
    res.status(404).json({ error: "Crew not found" });
    return;
  }

  const [session] = await db
    .select()
    .from(crewSessions)
    .where(and(eq(crewSessions.id, sessionId), eq(crewSessions.crewId, id)));
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  const {
    attendeeContactIds,
    note,
    durationMinutes = 90,
  } = req.body as {
    attendeeContactIds: number[];
    note?: string;
    durationMinutes?: number;
  };

  if (!attendeeContactIds || !Array.isArray(attendeeContactIds)) {
    res.status(400).json({ error: "attendeeContactIds is required" });
    return;
  }

  // Mark session complete
  const [updatedSession] = await db
    .update(crewSessions)
    .set({
      status: "completed",
      note: note ?? null,
      attendeeContactIds,
    })
    .where(eq(crewSessions.id, sessionId))
    .returning();

  // If there's a linked hang, mark it completed too
  if (session.hangId) {
    await db
      .update(hangs)
      .set({ status: "completed", recapNote: note ?? null, recappedAt: new Date() })
      .where(eq(hangs.id, session.hangId));
  }

  const hoursToAdd = durationMinutes / 60;
  const occurredAt = session.scheduledFor ?? new Date();
  const updatedContacts: Array<{
    contactId: number;
    contactName: string;
    hoursAdded: number;
  }> = [];

  // Apply Hall Hours individually to each attendee
  if (attendeeContactIds.length > 0) {
    const attendeeRows = await db
      .select()
      .from(contacts)
      .where(
        and(
          inArray(contacts.id, attendeeContactIds),
          eq(contacts.userId, userId),
        ),
      );

    for (const contact of attendeeRows) {
      const newHours = (contact.totalHallHours ?? 0) + hoursToAdd;
      await db
        .update(contacts)
        .set({ totalHallHours: newHours, lastHangAt: new Date() })
        .where(eq(contacts.id, contact.id));

      await db.insert(hangLogs).values({
        contactId: contact.id,
        occurredAt,
        durationMinutes,
        placeName: crew.defaultVenueName ?? undefined,
        activityDescription: note ?? `${crew.name} session`,
        wasInPerson: true,
      });

      updatedContacts.push({
        contactId: contact.id,
        contactName: contact.name,
        hoursAdded: hoursToAdd,
      });
    }
  }

  // Advance host rotation for the member who hosted this session
  if (session.hostContactId && crew.hostPolicy === "rotating") {
    const [hostMember] = await db
      .select()
      .from(crewMembers)
      .where(
        and(
          eq(crewMembers.crewId, id),
          eq(crewMembers.contactId, session.hostContactId),
        ),
      );
    if (hostMember) {
      const allMembers = await db
        .select()
        .from(crewMembers)
        .where(eq(crewMembers.crewId, id));
      const maxOrder = allMembers.reduce((m, x) => Math.max(m, x.hostOrder), 0);
      await db
        .update(crewMembers)
        .set({ hostOrder: maxOrder + 1 })
        .where(eq(crewMembers.id, hostMember.id));
    }
  }

  const [hostContact] = session.hostContactId
    ? await db.select().from(contacts).where(eq(contacts.id, session.hostContactId))
    : [undefined];

  res.json({
    session: { ...updatedSession, hostContactName: hostContact?.name ?? null },
    updatedContacts,
  });
});

// POST /crews/:id/sessions/:sessionId/skip — host passes their turn.
// Marks the scheduled session "skipped" and (for rotating crews) advances
// the host queue so the next eligible member is suggested next time. Used
// by the 24h "send invites or pass the turn" host reminder flow.
router.post("/crews/:id/sessions/:sessionId/skip", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const sessionId = parseInt(String(req.params.sessionId));
  const crew = await ownedCrew(userId, id);
  if (!crew) {
    res.status(404).json({ error: "Crew not found" });
    return;
  }
  const [session] = await db
    .select()
    .from(crewSessions)
    .where(and(eq(crewSessions.id, sessionId), eq(crewSessions.crewId, id)));
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  if (session.status !== "scheduled") {
    res
      .status(400)
      .json({ error: "Only scheduled sessions can be skipped" });
    return;
  }
  if (
    session.scheduledFor &&
    new Date(session.scheduledFor).getTime() <= Date.now()
  ) {
    res
      .status(400)
      .json({ error: "Session has already started" });
    return;
  }

  const [updatedSession] = await db
    .update(crewSessions)
    .set({ status: "skipped" })
    .where(eq(crewSessions.id, sessionId))
    .returning();

  // Cancel the linked hang draft so a stale invite never goes out.
  if (session.hangId) {
    await db
      .update(hangs)
      .set({ status: "cancelled" })
      .where(eq(hangs.id, session.hangId));
  }

  // Rotate host queue: bump the passing host to the back so next
  // computeNextSession proposes the following eligible member.
  if (session.hostContactId && crew.hostPolicy === "rotating") {
    const [hostMember] = await db
      .select()
      .from(crewMembers)
      .where(
        and(
          eq(crewMembers.crewId, id),
          eq(crewMembers.contactId, session.hostContactId),
        ),
      );
    if (hostMember) {
      const allMembers = await db
        .select()
        .from(crewMembers)
        .where(eq(crewMembers.crewId, id));
      const maxOrder = allMembers.reduce((m, x) => Math.max(m, x.hostOrder), 0);
      await db
        .update(crewMembers)
        .set({ hostOrder: maxOrder + 1 })
        .where(eq(crewMembers.id, hostMember.id));
    }
  }

  res.json({ session: updatedSession });
});

// GET /crews/:id/aggregates — pattern over time (12-month sparkline +
// per-member attendance) used by the crew detail screen to surface a
// gentle, non-gamified read on how the crew is actually doing. Streak
// here means "consecutive months at or above the cadence target", not a
// scoreboard.
router.get("/crews/:id/aggregates", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const crew = await ownedCrew(userId, id);
  if (!crew) {
    res.status(404).json({ error: "Crew not found" });
    return;
  }

  // Pull lifetime completed sessions and the current member roster.
  const allSessions = await db
    .select({
      id: crewSessions.id,
      scheduledFor: crewSessions.scheduledFor,
      createdAt: crewSessions.createdAt,
      status: crewSessions.status,
      attendeeContactIds: crewSessions.attendeeContactIds,
    })
    .from(crewSessions)
    .where(eq(crewSessions.crewId, id));
  const completed = allSessions.filter((s) => s.status === "completed");
  const members = await enrichMembers(crew.id);

  // Cadence → monthly target. Average days per month ≈ 30.4375.
  const cadenceDays = CADENCE_DAYS[crew.cadence] ?? 0;
  const monthlyTarget = cadenceDays > 0 ? 30.4375 / cadenceDays : 0;

  // Build 12 month buckets, oldest first, ending with the current month.
  const now = new Date();
  const buckets: Array<{ month: string; sessionsHeld: number; target: number }> = [];
  const monthKey = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    buckets.push({
      month: monthKey(d),
      sessionsHeld: 0,
      target: Math.round(monthlyTarget * 100) / 100,
    });
  }
  const bucketIdx = new Map(buckets.map((b, i) => [b.month, i]));
  for (const s of completed) {
    const when = s.scheduledFor ?? s.createdAt;
    const key = monthKey(new Date(when));
    const idx = bucketIdx.get(key);
    if (idx != null) buckets[idx].sessionsHeld += 1;
  }

  // Streak = consecutive trailing months meeting target. We exclude the
  // current (in-progress) month so an early-month dip doesn't break the
  // streak. ad_hoc crews have no target, so their streak is 0.
  let currentStreakMonths = 0;
  if (monthlyTarget > 0 && buckets.length >= 2) {
    for (let i = buckets.length - 2; i >= 0; i--) {
      if (buckets[i].sessionsHeld >= Math.floor(monthlyTarget)) {
        currentStreakMonths += 1;
      } else {
        break;
      }
    }
  }

  // Per-member attendance: a session is "eligible" for a member if it
  // happened inside the trailing 12-month window, on or after they
  // joined the crew, and before they were paused. The trailing window
  // matches the sparkline so the nudge reads against the same picture
  // the user is looking at — old history doesn't keep a member flagged
  // (or shielded) forever. `lastAttendedAt` looks across all history so
  // "LAST 2 YRS AGO" still reads correctly when relevant.
  const trailingWindowStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1),
  ).getTime();
  const memberAttendance = members.map((m) => {
    const joinedAt = new Date(m.createdAt).getTime();
    const pausedAt = m.pausedAt ? new Date(m.pausedAt).getTime() : null;
    let eligible = 0;
    let attended = 0;
    let lastAttendedAt: Date | null = null;
    for (const s of completed) {
      const whenSrc = s.scheduledFor ?? s.createdAt;
      const when = new Date(whenSrc).getTime();
      const ids = s.attendeeContactIds ?? [];
      // Track lifetime last-attended date (display-only), independent of
      // the trailing window used for the rate.
      if (ids.includes(m.contactId)) {
        const d = new Date(whenSrc);
        if (!lastAttendedAt || d > lastAttendedAt) lastAttendedAt = d;
      }
      if (when < trailingWindowStart) continue;
      if (when < joinedAt) continue;
      if (pausedAt != null && when > pausedAt) continue;
      eligible += 1;
      if (ids.includes(m.contactId)) {
        attended += 1;
      }
    }
    const attendanceRate = eligible > 0 ? attended / eligible : null;
    // Need at least 3 eligible sessions before we suggest a 1:1 — a brand
    // new member missing their first session shouldn't trip the prompt.
    const lowAttendance =
      eligible >= 3 && attendanceRate != null && attendanceRate < 0.5;
    return {
      memberId: m.id,
      contactId: m.contactId,
      contactName: m.contactName,
      eligibleSessions: eligible,
      attendedSessions: attended,
      attendanceRate:
        attendanceRate != null
          ? Math.round(attendanceRate * 1000) / 1000
          : null,
      lastAttendedAt: lastAttendedAt ? (lastAttendedAt as Date).toISOString() : null,
      lowAttendance,
    };
  });

  res.json({
    crewId: crew.id,
    cadence: crew.cadence,
    monthlyTarget: Math.round(monthlyTarget * 100) / 100,
    sparkline: buckets,
    currentStreakMonths,
    totalCompletedSessions: completed.length,
    memberAttendance,
  });
});

// ── Crew thread (chat) ──────────────────────────────────────────────────
// One shared message feed per crew. Owner posts; messages can optionally
// be attributed to a member contact. Read state is per-user via
// `crewThreadReads.lastReadAt`.

// GET /crews/:id/messages
router.get("/crews/:id/messages", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const crew = await ownedCrew(userId, id);
  if (!crew) {
    res.status(404).json({ error: "Crew not found" });
    return;
  }
  const rows = await db
    .select({
      id: crewMessages.id,
      crewId: crewMessages.crewId,
      userId: crewMessages.userId,
      authorContactId: crewMessages.authorContactId,
      authorContactName: contacts.name,
      body: crewMessages.body,
      createdAt: crewMessages.createdAt,
    })
    .from(crewMessages)
    .leftJoin(contacts, eq(contacts.id, crewMessages.authorContactId))
    .where(eq(crewMessages.crewId, id))
    .orderBy(crewMessages.createdAt);

  // Per-message read receipts: which member contacts have been marked as
  // having seen each message.
  const messageIds = rows.map((r) => r.id);
  const seenRows = messageIds.length
    ? await db
        .select({
          messageId: crewMessageReads.messageId,
          contactId: crewMessageReads.contactId,
          contactName: contacts.name,
          readAt: crewMessageReads.readAt,
        })
        .from(crewMessageReads)
        .innerJoin(contacts, eq(contacts.id, crewMessageReads.contactId))
        .where(inArray(crewMessageReads.messageId, messageIds))
    : [];
  const seenByMessage = new Map<
    number,
    Array<{ contactId: number; contactName: string; readAt: Date }>
  >();
  for (const s of seenRows) {
    const list = seenByMessage.get(s.messageId) ?? [];
    list.push({ contactId: s.contactId, contactName: s.contactName, readAt: s.readAt });
    seenByMessage.set(s.messageId, list);
  }
  const messages = rows.map((r) => ({
    ...r,
    seenBy: seenByMessage.get(r.id) ?? [],
  }));

  const [readRow] = await db
    .select()
    .from(crewThreadReads)
    .where(
      and(
        eq(crewThreadReads.crewId, id),
        eq(crewThreadReads.userId, userId),
      ),
    );
  const lastReadAt = readRow?.lastReadAt ?? null;

  res.json({ messages, lastReadAt });
});

// POST /crews/:id/messages
router.post("/crews/:id/messages", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const crew = await ownedCrew(userId, id);
  if (!crew) {
    res.status(404).json({ error: "Crew not found" });
    return;
  }
  const { body, authorContactId } = req.body as {
    body: string;
    authorContactId?: number | null;
  };
  const trimmed = (body ?? "").trim();
  if (!trimmed) {
    res.status(400).json({ error: "body is required" });
    return;
  }
  if (trimmed.length > 1000) {
    res.status(400).json({ error: "body must be 1000 characters or fewer" });
    return;
  }

  // If a contact attribution is supplied, verify it actually belongs to a
  // member of this crew so we don't leak unrelated names into the thread.
  if (authorContactId) {
    const [member] = await db
      .select()
      .from(crewMembers)
      .where(
        and(
          eq(crewMembers.crewId, id),
          eq(crewMembers.contactId, authorContactId),
        ),
      );
    if (!member) {
      res.status(400).json({ error: "authorContactId is not a member of this crew" });
      return;
    }
  }

  const [msg] = await db
    .insert(crewMessages)
    .values({
      crewId: id,
      userId,
      authorContactId: authorContactId ?? null,
      body: trimmed,
    })
    .returning();

  // If this is a relayed message attributed to a specific member, that
  // member has obviously "seen" it (they sent it). Mark that read receipt.
  if (authorContactId) {
    await db
      .insert(crewMessageReads)
      .values({ messageId: msg.id, contactId: authorContactId });
  }

  // Auto-mark-read for the poster — they obviously saw their own message.
  const now = new Date();
  const [existingRead] = await db
    .select()
    .from(crewThreadReads)
    .where(
      and(
        eq(crewThreadReads.crewId, id),
        eq(crewThreadReads.userId, userId),
      ),
    );
  if (existingRead) {
    await db
      .update(crewThreadReads)
      .set({ lastReadAt: now })
      .where(eq(crewThreadReads.id, existingRead.id));
  } else {
    await db
      .insert(crewThreadReads)
      .values({ crewId: id, userId, lastReadAt: now });
  }

  const authorName = authorContactId
    ? (
        await db
          .select({ name: contacts.name })
          .from(contacts)
          .where(eq(contacts.id, authorContactId))
      )[0]?.name ?? null
    : null;

  const seenBy = authorContactId
    ? [
        {
          contactId: authorContactId,
          contactName: authorName ?? "",
          readAt: now,
        },
      ]
    : [];

  res.status(201).json({ ...msg, authorContactName: authorName, seenBy });
});

// POST /crews/:id/messages/:messageId/seen
// Toggle a per-member read receipt for one message. Body: { contactId,
// seen } where seen=true upserts a read row, seen=false removes it.
router.post(
  "/crews/:id/messages/:messageId/seen",
  requireAuth,
  async (req, res) => {
    const userId = getUserId(req);
    const id = parseInt(String(req.params.id));
    const messageId = parseInt(String(req.params.messageId));
    const crew = await ownedCrew(userId, id);
    if (!crew) {
      res.status(404).json({ error: "Crew not found" });
      return;
    }
    const { contactId, seen } = req.body as {
      contactId: number;
      seen: boolean;
    };
    if (!contactId || typeof seen !== "boolean") {
      res.status(400).json({ error: "contactId and seen are required" });
      return;
    }
    // Verify the message belongs to this crew (and so transitively to the
    // user's crew) and the contact is a member.
    const [msg] = await db
      .select()
      .from(crewMessages)
      .where(and(eq(crewMessages.id, messageId), eq(crewMessages.crewId, id)));
    if (!msg) {
      res.status(404).json({ error: "Message not found" });
      return;
    }
    const [member] = await db
      .select()
      .from(crewMembers)
      .where(
        and(eq(crewMembers.crewId, id), eq(crewMembers.contactId, contactId)),
      );
    if (!member) {
      res.status(400).json({ error: "contactId is not a member of this crew" });
      return;
    }
    if (seen) {
      const [existing] = await db
        .select()
        .from(crewMessageReads)
        .where(
          and(
            eq(crewMessageReads.messageId, messageId),
            eq(crewMessageReads.contactId, contactId),
          ),
        );
      if (!existing) {
        await db
          .insert(crewMessageReads)
          .values({ messageId, contactId });
      }
    } else {
      await db
        .delete(crewMessageReads)
        .where(
          and(
            eq(crewMessageReads.messageId, messageId),
            eq(crewMessageReads.contactId, contactId),
          ),
        );
    }
    const seenRows = await db
      .select({
        contactId: crewMessageReads.contactId,
        contactName: contacts.name,
        readAt: crewMessageReads.readAt,
      })
      .from(crewMessageReads)
      .innerJoin(contacts, eq(contacts.id, crewMessageReads.contactId))
      .where(eq(crewMessageReads.messageId, messageId));
    res.json({ messageId, seenBy: seenRows });
  },
);

// POST /crews/:id/messages/read
router.post("/crews/:id/messages/read", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const crew = await ownedCrew(userId, id);
  if (!crew) {
    res.status(404).json({ error: "Crew not found" });
    return;
  }
  const now = new Date();
  const [existing] = await db
    .select()
    .from(crewThreadReads)
    .where(
      and(
        eq(crewThreadReads.crewId, id),
        eq(crewThreadReads.userId, userId),
      ),
    );
  if (existing) {
    await db
      .update(crewThreadReads)
      .set({ lastReadAt: now })
      .where(eq(crewThreadReads.id, existing.id));
  } else {
    await db
      .insert(crewThreadReads)
      .values({ crewId: id, userId, lastReadAt: now });
  }
  res.json({ lastReadAt: now });
});

export default router;
