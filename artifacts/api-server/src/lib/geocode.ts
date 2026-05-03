// Best-effort geocoding via Google Places Text Search. Used to attach
// lat/lng to contacts and trips so /trips/:id/candidates can do real radius
// matching. Returns null on any failure or missing API key — callers MUST
// handle that gracefully (substring match remains as a fallback).

interface GeocodeResult {
  latitude: number;
  longitude: number;
}

interface PlacesTextSearchResponse {
  results?: Array<{
    geometry?: { location?: { lat?: number; lng?: number } };
  }>;
}

export async function geocodePlace(query: string): Promise<GeocodeResult | null> {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) return null;
  const trimmed = query.trim();
  if (!trimmed) return null;
  try {
    const url = new URL("https://maps.googleapis.com/maps/api/place/textsearch/json");
    url.searchParams.set("query", trimmed);
    url.searchParams.set("key", key);
    const r = await fetch(url.toString());
    if (!r.ok) return null;
    const data = (await r.json()) as PlacesTextSearchResponse;
    const loc = data.results?.[0]?.geometry?.location;
    if (loc?.lat == null || loc?.lng == null) return null;
    return { latitude: loc.lat, longitude: loc.lng };
  } catch {
    return null;
  }
}

// Composes a "City, Region, Country" query string from the available parts.
export function composePlaceQuery(parts: {
  city?: string | null;
  region?: string | null;
  country?: string | null;
}): string {
  return [parts.city, parts.region, parts.country].filter(Boolean).join(", ").trim();
}

// Haversine distance in miles between two lat/lng points.
export function haversineMiles(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const R = 3958.7613; // Earth radius (miles)
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
