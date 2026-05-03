import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { contacts, hangLogs, hangs, invitations, crewStandings, crewMembers } from "@workspace/db/schema";
import { eq, desc, and, or, isNull, lte } from "drizzle-orm";
import { requireAuth, getUserId } from "../lib/auth";
import { geocodePlace, composePlaceQuery } from "../lib/geocode";

const CADENCE_DAYS: Record<string, number> = {
  weekly: 7,
  biweekly: 14,
  monthly: 30,
  ad_hoc: 0,
};

const router: IRouter = Router();

function daysSince(date: Date | null | undefined): number | null {
  if (!date) return null;
  return Math.floor((Date.now() - new Date(date).getTime()) / (1000 * 60 * 60 * 24));
}

// "Drift clock" is the days since the most recent meaningful interaction —
// either an in-person hang OR an async touch (voice memo, phone call, etc).
// We expose this on the legacy `daysSinceLastHang` field so existing clients
// keep working without a coordinated rename.
function driftDays(c: { lastHangAt: Date | null; lastTouchAt: Date | null }): number | null {
  const a = c.lastHangAt?.getTime() ?? 0;
  const b = c.lastTouchAt?.getTime() ?? 0;
  const latest = Math.max(a, b);
  if (latest === 0) return null;
  return Math.floor((Date.now() - latest) / (1000 * 60 * 60 * 24));
}

// Returns a Map<contactId, hangId[]> of cancelled hangs whose recovery flow
// is still open for the current user — i.e. needsRebook = true and either no
// snooze set or the snooze window has elapsed. The contact-card badge reads
// from this map; any non-empty entry surfaces "NEEDS REBOOK".
async function fetchNeedsRebookByContact(userId: number): Promise<Map<number, number[]>> {
  const now = new Date();
  const rows = await db
    .select({
      hangId: hangs.id,
      contactId: invitations.contactId,
    })
    .from(hangs)
    .innerJoin(invitations, eq(invitations.hangId, hangs.id))
    .where(
      and(
        eq(hangs.hostUserId, userId),
        eq(hangs.needsRebook, true),
        or(isNull(hangs.rebookSnoozedUntil), lte(hangs.rebookSnoozedUntil, now)),
      ),
    );
  const map = new Map<number, number[]>();
  for (const r of rows) {
    const list = map.get(r.contactId) ?? [];
    list.push(r.hangId);
    map.set(r.contactId, list);
  }
  return map;
}

// Maps cadence enum → approximate days so the drift threshold on the mobile
// client can tighten for contacts who belong to a standing crew.
const CADENCE_DAYS: Record<string, number> = {
  weekly: 7,
  biweekly: 14,
  monthly: 30,
  ad_hoc: 0,
};

// Returns a Map<contactId, minCadenceDays> across all active (non-paused) crew
// memberships for the given user's contacts.  Only cadences > 0 are included.
async function fetchCrewCadenceDaysByContact(userId: number): Promise<Map<number, number>> {
  const rows = await db
    .select({
      contactId: crewMembers.contactId,
      cadence: crewStandings.cadence,
    })
    .from(crewMembers)
    .innerJoin(crewStandings, eq(crewStandings.id, crewMembers.crewId))
    .where(
      and(
        eq(crewStandings.userId, userId),
        isNull(crewMembers.pausedAt),
      ),
    );
  const map = new Map<number, number>();
  for (const r of rows) {
    const days = CADENCE_DAYS[r.cadence] ?? 0;
    if (days === 0) continue;
    const current = map.get(r.contactId);
    if (current == null || days < current) {
      map.set(r.contactId, days);
    }
  }
  return map;
}

router.get("/contacts", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const rows = await db
    .select()
    .from(contacts)
    .where(eq(contacts.userId, userId))
    .orderBy(desc(contacts.createdAt));
  const [needsRebookByContact, crewCadenceDaysByContact] = await Promise.all([
    fetchNeedsRebookByContact(userId),
    fetchCrewCadenceDaysByContact(userId),
  ]);
  const result = rows.map((c) => ({
    ...c,
    daysSinceLastHang: driftDays(c),
    needsRebookHangIds: needsRebookByContact.get(c.id) ?? [],
    crewCadenceDays: crewCadenceDaysByContact.get(c.id) ?? null,
  }));
  res.json(result);
});

router.post("/contacts", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { name, photoUrl, phone, email, preferredChannel, tier, locality, city, region, country, timezone, address, howWeMet, familyNotes, obsessions, notes, birthday } = req.body as {
    name: string;
    photoUrl?: string;
    phone?: string;
    email?: string;
    preferredChannel?: "sms" | "email" | "phone" | "copy";
    tier?: "inner_5" | "sympathy_15" | "affinity_50" | "unranked";
    locality?: "local" | "diaspora";
    city?: string;
    region?: string;
    country?: string;
    timezone?: string;
    address?: string;
    howWeMet?: string;
    familyNotes?: string;
    obsessions?: string[];
    notes?: string;
    birthday?: string;
  };
  if (!name) {
    res.status(400).json({ error: "name is required" });
    return;
  }
  const placeQuery = composePlaceQuery({ city, region, country });
  const geo = placeQuery ? await geocodePlace(placeQuery) : null;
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
      region,
      country,
      timezone,
      latitude: geo?.latitude ?? null,
      longitude: geo?.longitude ?? null,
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

// POST /contacts/import — bulk import from device contacts
router.post("/contacts/import", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { contacts: incoming } = req.body as {
    contacts: Array<{
      name: string;
      phone?: string;
      email?: string;
      photoUrl?: string;
    }>;
  };
  if (!incoming?.length) {
    res.status(400).json({ error: "contacts array is required" });
    return;
  }
  // Deduplicate by phone or email against existing contacts
  const existing = await db.select().from(contacts).where(eq(contacts.userId, userId));
  const existingPhones = new Set(existing.map((c) => c.phone).filter(Boolean));
  const existingEmails = new Set(existing.map((c) => c.email).filter(Boolean));
  const toInsert = incoming
    .filter((c) => c.name)
    .filter((c) => {
      if (c.phone && existingPhones.has(c.phone)) return false;
      if (c.email && existingEmails.has(c.email)) return false;
      return true;
    })
    .map((c) => ({
      userId,
      name: c.name,
      phone: c.phone,
      email: c.email,
      photoUrl: c.photoUrl,
      tier: "unranked" as const,
      locality: "local" as const,
    }));
  if (!toInsert.length) {
    res.json({ imported: 0, skipped: incoming.length });
    return;
  }
  const inserted = await db.insert(contacts).values(toInsert).returning();
  res.json({ imported: inserted.length, skipped: incoming.length - inserted.length });
});

router.get("/contacts/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, id), eq(contacts.userId, userId)));
  if (!contact) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }
  const [needsRebookByContact, crewCadenceDaysByContact] = await Promise.all([
    fetchNeedsRebookByContact(userId),
    fetchCrewCadenceDaysByContact(userId),
  ]);
  res.json({
    ...contact,
    daysSinceLastHang: driftDays(contact),
    needsRebookHangIds: needsRebookByContact.get(contact.id) ?? [],
    crewCadenceDays: crewCadenceDaysByContact.get(contact.id) ?? null,
  });
});

router.patch("/contacts/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [existing] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, id), eq(contacts.userId, userId)));
  if (!existing) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }
  const body = req.body as Partial<{
    name: string;
    photoUrl: string;
    phone: string;
    email: string;
    preferredChannel: "sms" | "email" | "phone" | "copy";
    tier: "inner_5" | "sympathy_15" | "affinity_50" | "unranked";
    locality: "local" | "diaspora";
    city: string;
    region: string;
    country: string;
    timezone: string;
    howWeMet: string;
    familyNotes: string;
    obsessions: string[];
    notes: string;
    birthday: string;
  }>;
  // Only patch fields the client actually sent; otherwise we'd null-out fields
  // a partial PATCH didn't intend to change.
  const patch: Partial<typeof contacts.$inferInsert> = {};
  for (const k of [
    "name", "photoUrl", "phone", "email", "preferredChannel", "tier", "locality",
    "city", "region", "country", "timezone", "howWeMet", "familyNotes", "obsessions", "notes",
  ] as const) {
    if (body[k] !== undefined) (patch as Record<string, unknown>)[k] = body[k];
  }
  if (body.birthday !== undefined) patch.birthday = body.birthday;

  // Re-geocode when any locality field changed.
  if (body.city !== undefined || body.region !== undefined || body.country !== undefined) {
    const geo = await geocodePlace(
      composePlaceQuery({
        city: body.city ?? existing.city,
        region: body.region ?? existing.region,
        country: body.country ?? existing.country,
      }),
    );
    patch.latitude = geo?.latitude ?? null;
    patch.longitude = geo?.longitude ?? null;
  }

  if (Object.keys(patch).length === 0) {
    res.json({ ...existing, daysSinceLastHang: driftDays(existing) });
    return;
  }
  const [updated] = await db
    .update(contacts)
    .set(patch)
    .where(eq(contacts.id, id))
    .returning();
  res.json({ ...updated, daysSinceLastHang: driftDays(updated) });
});

router.delete("/contacts/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [existing] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, id), eq(contacts.userId, userId)));
  if (!existing) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }
  await db.delete(contacts).where(eq(contacts.id, id));
  res.status(204).send();
});

router.get("/contacts/:id/logs", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  // Verify ownership
  const [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, id), eq(contacts.userId, userId)));
  if (!contact) {
    res.status(404).json({ error: "Contact not found" });
    return;
  }
  const logs = await db
    .select()
    .from(hangLogs)
    .where(eq(hangLogs.contactId, id))
    .orderBy(desc(hangLogs.occurredAt));
  res.json(logs);
});

export default router;
