import { Router, type IRouter } from "express";
import { MILWAUKEE_VENUES } from "../data/milwaukee-venues";
import { anthropic } from "@workspace/integrations-anthropic-ai";
import { requireAuth } from "../lib/auth";

const router: IRouter = Router();
const MODEL = "claude-sonnet-4-6";

type GooglePlace = {
  place_id?: string;
  name?: string;
  formatted_address?: string;
  rating?: number;
  user_ratings_total?: number;
  types?: string[];
  editorial_summary?: { overview?: string };
};

type SearchResult = {
  id: string;
  name: string;
  address: string;
  category: string;
  source: "google_places" | "milwaukee_corpus";
  rating?: number;
  ratingsCount?: number;
};

// GET /venues/search?q=...&lat=...&lng=...
// Hits Google Places Text Search if GOOGLE_PLACES_API_KEY is set; otherwise
// falls back to a substring filter against the local Milwaukee corpus so the
// wizard's Search tab keeps working in dev without keys.
router.get("/venues/search", requireAuth, async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  const lat = req.query.lat ? Number(req.query.lat) : undefined;
  const lng = req.query.lng ? Number(req.query.lng) : undefined;

  if (!q) {
    res.json([]);
    return;
  }

  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (key) {
    try {
      const params = new URLSearchParams({
        query: q,
        key,
      });
      if (lat != null && lng != null) {
        params.set("location", `${lat},${lng}`);
        params.set("radius", "20000");
      }
      const url = `https://maps.googleapis.com/maps/api/place/textsearch/json?${params.toString()}`;
      const r = await fetch(url);
      const data = (await r.json()) as { status?: string; results?: GooglePlace[] };
      // Google returns HTTP 200 even for REQUEST_DENIED / OVER_QUERY_LIMIT —
      // only treat OK or ZERO_RESULTS as authoritative; otherwise fall back.
      const okStatus = data.status === "OK" || data.status === "ZERO_RESULTS";
      if (r.ok && okStatus) {
        const results: SearchResult[] = (data.results ?? []).slice(0, 10).map((p) => ({
          id: p.place_id ?? p.name ?? Math.random().toString(36).slice(2),
          name: p.name ?? "Unnamed venue",
          address: p.formatted_address ?? "",
          category: p.types?.[0] ?? "venue",
          source: "google_places",
          rating: p.rating,
          ratingsCount: p.user_ratings_total,
        }));
        res.json(results);
        return;
      }
      // fall through to local corpus on bad status
    } catch {
      // fall through to local corpus
    }
  }

  const lower = q.toLowerCase();
  const filtered: SearchResult[] = MILWAUKEE_VENUES.filter(
    (v) =>
      v.name.toLowerCase().includes(lower) ||
      v.category.toLowerCase().includes(lower) ||
      (v.address ?? "").toLowerCase().includes(lower) ||
      (v.tags ?? []).some((t) => t.toLowerCase().includes(lower)),
  )
    .slice(0, 10)
    .map((v) => ({
      id: v.id,
      name: v.name,
      address: v.address,
      category: v.category,
      source: "milwaukee_corpus" as const,
    }));
  res.json(filtered);
});

router.get("/venues", requireAuth, (_req, res) => {
  const sorted = [...MILWAUKEE_VENUES].sort(
    (a, b) => b.talkFriendlinessScore - a.talkFriendlinessScore,
  );
  res.json(sorted);
});

router.get("/venues/suggest", requireAuth, (req, res) => {
  const limit = parseInt((req.query.limit as string) || "5");
  const category = req.query.category as string | undefined;

  let venues = [...MILWAUKEE_VENUES];
  if (category) {
    venues = venues.filter((v) => v.category === category);
  }
  const sorted = venues
    .sort((a, b) => b.talkFriendlinessScore - a.talkFriendlinessScore)
    .slice(0, limit);
  res.json(sorted);
});

router.post("/venues/score", requireAuth, async (req, res) => {
  const { name, reviews, hours } = req.body as {
    name: string;
    reviews?: string;
    hours?: string;
  };

  if (!name) {
    res.status(400).json({ error: "name is required" });
    return;
  }

  // Hardcoded prompt template per spec — do not paraphrase. The venue name
  // is embedded in the reviews string the caller supplies (e.g., from Google
  // Places `editorial_summary` + reviews) so the spec template stays verbatim.
  const reviewsWithName = name
    ? `Venue: ${name}. ${reviews ?? "No reviews provided"}`
    : (reviews ?? "No reviews provided");
  const prompt =
    `Score this venue for a 90-min platonic hangout between two adult friends. Score 0-100:\n` +
    `- Quiet enough to hold a conversation without raising voice (0-30)\n` +
    `- Lingerable: staff won't push you out after one drink (0-20)  \n` +
    `- Not optimized for a different purpose (0-20)\n` +
    `- Seating that supports two people facing each other (0-15)\n` +
    `- Open at hangout-friendly times (0-15)\n` +
    `Return JSON only: { "score": int, "rationale": "one sentence", "best_time": "e.g. Saturday 2pm", "tags": ["quiet","afternoon"] }\n` +
    `Reviews: <<<${reviewsWithName}>>>. Hours: <<<${hours ?? "Unknown"}>>>`;

  const message = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 300,
    messages: [{ role: "user", content: prompt }],
  });

  const text = message.content[0]?.type === "text" ? message.content[0].text : "{}";
  try {
    const parsed = JSON.parse(text.trim()) as {
      score?: number;
      rationale?: string;
      best_time?: string;
      tags?: string[];
    };
    res.json({
      score: parsed.score ?? 0,
      rationale: parsed.rationale ?? "",
      bestTime: parsed.best_time ?? "",
      tags: parsed.tags ?? [],
    });
  } catch {
    res.json({ score: 0, rationale: "Unable to score", bestTime: "", tags: [] });
  }
});

export default router;
