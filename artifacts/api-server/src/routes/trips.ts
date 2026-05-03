import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { trips, contacts } from "@workspace/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { requireAuth, getUserId } from "../lib/auth";
import { geocodePlace, composePlaceQuery, haversineMiles } from "../lib/geocode";

const router: IRouter = Router();

function safeDate(input: unknown): string | null {
  if (typeof input !== "string" || !input.trim()) return null;
  // Accept YYYY-MM-DD straight; reject otherwise so postgres "date" cast doesn't blow up.
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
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
  const { destinationCity, destinationRegion, destinationCountry, startDate, endDate, notes, radiusMi } =
    req.body as {
      destinationCity?: string;
      destinationRegion?: string;
      destinationCountry?: string;
      startDate?: string;
      endDate?: string;
      notes?: string;
      radiusMi?: number;
    };
  const start = safeDate(startDate);
  const end = safeDate(endDate);
  if (!destinationCity || !start || !end) {
    res.status(400).json({ error: "destinationCity, startDate, endDate required (YYYY-MM-DD)" });
    return;
  }
  if (end < start) {
    res.status(400).json({ error: "endDate must be on or after startDate" });
    return;
  }
  const geo = await geocodePlace(
    composePlaceQuery({ city: destinationCity, region: destinationRegion, country: destinationCountry }),
  );
  const [created] = await db
    .insert(trips)
    .values({
      userId,
      destinationCity,
      destinationRegion: destinationRegion ?? null,
      destinationCountry: destinationCountry ?? null,
      destinationLatitude: geo?.latitude ?? null,
      destinationLongitude: geo?.longitude ?? null,
      radiusMi: typeof radiusMi === "number" && radiusMi > 0 ? Math.round(radiusMi) : 50,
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
  const { destinationCity, destinationRegion, destinationCountry, startDate, endDate, notes, radiusMi } =
    req.body as Partial<{
      destinationCity: string;
      destinationRegion: string;
      destinationCountry: string;
      startDate: string;
      endDate: string;
      notes: string;
      radiusMi: number;
    }>;
  const patch: Partial<typeof trips.$inferInsert> = {};
  if (destinationCity !== undefined) patch.destinationCity = destinationCity;
  if (destinationRegion !== undefined) patch.destinationRegion = destinationRegion;
  if (destinationCountry !== undefined) patch.destinationCountry = destinationCountry;
  if (typeof radiusMi === "number" && radiusMi > 0) patch.radiusMi = Math.round(radiusMi);
  if (
    destinationCity !== undefined ||
    destinationRegion !== undefined ||
    destinationCountry !== undefined
  ) {
    const geo = await geocodePlace(
      composePlaceQuery({
        city: destinationCity ?? existing.destinationCity,
        region: destinationRegion ?? existing.destinationRegion,
        country: destinationCountry ?? existing.destinationCountry,
      }),
    );
    patch.destinationLatitude = geo?.latitude ?? null;
    patch.destinationLongitude = geo?.longitude ?? null;
  }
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
  // Re-validate range after merging the partial patch onto existing values.
  const finalStart = patch.startDate ?? existing.startDate;
  const finalEnd = patch.endDate ?? existing.endDate;
  if (finalEnd < finalStart) {
    res.status(400).json({ error: "endDate must be on or after startDate" });
    return;
  }
  if (Object.keys(patch).length === 0) {
    res.json(existing);
    return;
  }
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
  const tokenize = (s: string) =>
    s.toLowerCase().split(/[^a-z0-9]+/i).filter(Boolean);
  const cityTokensTrip = tokenize(trip.destinationCity);
  const regionTokensTrip = tokenize(trip.destinationRegion ?? "");
  const countryTokensTrip = tokenize(trip.destinationCountry ?? "");
  const tripCoords =
    trip.destinationLatitude != null && trip.destinationLongitude != null
      ? { latitude: trip.destinationLatitude, longitude: trip.destinationLongitude }
      : null;

  const allContacts = await db
    .select()
    .from(contacts)
    .where(eq(contacts.userId, userId));

  // Two-tier match: prefer geospatial radius when both endpoints are
  // geocoded, fall back to coarse substring match on city/region/country
  // for legacy contacts without coords.
  const matched = allContacts.filter((c) => {
    const contactCoords =
      c.latitude != null && c.longitude != null
        ? { latitude: c.latitude, longitude: c.longitude }
        : null;
    if (tripCoords && contactCoords) {
      return haversineMiles(tripCoords, contactCoords) <= trip.radiusMi;
    }
    // Token-based fallback: tokenize both sides and require ALL trip tokens
    // to be present in the contact field. This handles multi-word cities
    // ("Los Angeles") without overmatching short tokens ("LA" → "Atlanta").
    const cityTokens = new Set(tokenize(c.city ?? ""));
    const regionTokens = new Set(tokenize(c.region ?? ""));
    const countryTokens = new Set(tokenize(c.country ?? ""));
    const allIn = (needle: string[], haystack: Set<string>) =>
      needle.length > 0 && needle.every((t) => haystack.has(t));
    if (allIn(cityTokensTrip, cityTokens)) return true;
    if (allIn(regionTokensTrip, regionTokens)) return true;
    if (allIn(countryTokensTrip, countryTokens)) return true;
    return false;
  });

  // Sort by drift descending (longest since the latest interaction first).
  matched.sort((a, b) => {
    const ax = Math.max(a.lastHangAt?.getTime() ?? 0, a.lastTouchAt?.getTime() ?? 0);
    const bx = Math.max(b.lastHangAt?.getTime() ?? 0, b.lastTouchAt?.getTime() ?? 0);
    return ax - bx;
  });
  res.json(matched);
});

export default router;
