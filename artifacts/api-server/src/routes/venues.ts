import { Router, type IRouter } from "express";
import { MILWAUKEE_VENUES } from "../data/milwaukee-venues";
import { anthropic } from "@workspace/integrations-anthropic-ai";
import { requireAuth } from "../lib/auth";

const router: IRouter = Router();
const MODEL = "claude-sonnet-4-6";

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

  const prompt = `You are scoring a venue for a 90-minute platonic hangout between two adult friends.

Score 0-100 across these dimensions:
- Quiet enough to hold a conversation without raising your voice (0-30)
- Lingerable: staff won't push you out after one drink (0-20)
- Not optimized for a different purpose (loud sports bar, fast-casual takeout) (0-20)
- Has seating that supports two people facing each other (0-15)
- Open at hangout-friendly times (afternoon, early evening) (0-15)

Venue: ${name}
Reviews: ${reviews ?? "No reviews provided"}
Hours: ${hours ?? "Unknown"}

Return JSON only:
{ "score": int, "rationale": "one sentence", "best_time": "e.g., Saturday 2pm", "tags": ["quiet","afternoon"] }`;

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
