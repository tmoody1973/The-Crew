import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { trips, contacts } from "@workspace/db/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { requireAuth, getUserId } from "../lib/auth";

const router: IRouter = Router();

function safeDate(input: unknown): string | null {
  if (typeof input !== "string" || !input.trim()) return null;
  // Accept YYYY-MM-DD straight; reject otherwise so postgres "date" cast doesn't blow up.
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

router.get("/trips", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const rows = await db
    .select()
    .from(trips)
    .where(eq(trips.userId, userId))
    .orderBy(desc(trips.startDate));
  res.json(rows);
});

router.post("/trips", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { destinationCity, destinationRegion, destinationCountry, startDate, endDate, notes } =
    req.body as {
      destinationCity?: string;
      destinationRegion?: string;
      destinationCountry?: string;
      startDate?: string;
      endDate?: string;
      notes?: string;
    };
  const start = safeDate(startDate);
  const end = safeDate(endDate);
  if (!destinationCity || !start || !end) {
    res.status(400).json({ error: "destinationCity, startDate, endDate required (YYYY-MM-DD)" });
    return;
  }
  const [created] = await db
    .insert(trips)
    .values({
      userId,
      destinationCity,
      destinationRegion: destinationRegion ?? null,
      destinationCountry: destinationCountry ?? null,
      startDate: start,
      endDate: end,
      notes: notes ?? null,
    })
    .returning();
  res.status(201).json(created);
});

router.patch("/trips/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [existing] = await db
    .select()
    .from(trips)
    .where(and(eq(trips.id, id), eq(trips.userId, userId)));
  if (!existing) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }
  const { destinationCity, destinationRegion, destinationCountry, startDate, endDate, notes } =
    req.body as Partial<{
      destinationCity: string;
      destinationRegion: string;
      destinationCountry: string;
      startDate: string;
      endDate: string;
      notes: string;
    }>;
  const patch: Partial<typeof trips.$inferInsert> = {};
  if (destinationCity !== undefined) patch.destinationCity = destinationCity;
  if (destinationRegion !== undefined) patch.destinationRegion = destinationRegion;
  if (destinationCountry !== undefined) patch.destinationCountry = destinationCountry;
  if (startDate !== undefined) {
    const d = safeDate(startDate);
    if (!d) {
      res.status(400).json({ error: "Invalid startDate" });
      return;
    }
    patch.startDate = d;
  }
  if (endDate !== undefined) {
    const d = safeDate(endDate);
    if (!d) {
      res.status(400).json({ error: "Invalid endDate" });
      return;
    }
    patch.endDate = d;
  }
  if (notes !== undefined) patch.notes = notes;
  const [updated] = await db.update(trips).set(patch).where(eq(trips.id, id)).returning();
  res.json(updated);
});

router.delete("/trips/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [existing] = await db
    .select()
    .from(trips)
    .where(and(eq(trips.id, id), eq(trips.userId, userId)));
  if (!existing) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }
  await db.delete(trips).where(eq(trips.id, id));
  res.status(204).send();
});

// Find candidates within the destination — case-insensitive substring match
// against contact city/region/country. We deliberately avoid geocoding to keep
// the trip tool usable without external API dependencies.
router.get("/trips/:id/candidates", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [trip] = await db
    .select()
    .from(trips)
    .where(and(eq(trips.id, id), eq(trips.userId, userId)));
  if (!trip) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }
  const city = trip.destinationCity.toLowerCase();
  const region = trip.destinationRegion?.toLowerCase() ?? "";
  const country = trip.destinationCountry?.toLowerCase() ?? "";

  const allContacts = await db
    .select()
    .from(contacts)
    .where(eq(contacts.userId, userId));

  const matched = allContacts.filter((c) => {
    const cc = (c.city ?? "").toLowerCase();
    const cr = (c.region ?? "").toLowerCase();
    const cy = (c.country ?? "").toLowerCase();
    if (cc && cc.includes(city)) return true;
    if (region && cr && cr.includes(region)) return true;
    if (country && cy && cy.includes(country)) return true;
    return false;
  });

  // Sort by drift descending (longest since contact first).
  matched.sort((a, b) => {
    const ax = a.lastHangAt?.getTime() ?? a.lastTouchAt?.getTime() ?? 0;
    const bx = b.lastHangAt?.getTime() ?? b.lastTouchAt?.getTime() ?? 0;
    return ax - bx;
  });
  res.json(matched);
});

// Suppress unused warning
void sql;

export default router;
