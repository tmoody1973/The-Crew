import { Router, type IRouter } from "express";
import { anthropic } from "@workspace/integrations-anthropic-ai";
import { db } from "@workspace/db";
import { invitations, hangs } from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";
import { requireAuth, getUserId } from "../lib/auth";

const router: IRouter = Router();

const MODEL = "claude-sonnet-4-6";

router.post("/claude/generate-invites", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { hangId, hostName, invitations: inviteContexts, placeName, scheduledAt, durationMinutes, vibe } = req.body;

  if (!inviteContexts?.length) {
    res.status(400).json({ error: "invitations context required" });
    return;
  }

  const dateStr = scheduledAt
    ? new Date(scheduledAt).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })
    : "TBD";

  const results = [];

  for (const ctx of inviteContexts) {
    const {
      invitationId,
      contactId,
      contactName,
      daysSinceLastHang,
      familyNotes,
      obsessions: _obsessions,
      notes,
      hallHours: _hallHours,
      lastPlace,
      lastActivity,
    } = ctx as {
      invitationId?: number;
      contactId: number;
      contactName: string;
      daysSinceLastHang?: number;
      familyNotes?: string;
      obsessions?: string[];
      notes?: string;
      hallHours?: number;
      lastPlace?: string;
      lastActivity?: string;
    };

    // Hardcoded prompt template per spec — do not paraphrase.
    const prompt =
      `You are writing a 1:1 SMS invite from ${hostName} to ${contactName}.\n` +
      `Constraints: 2-3 lines max. Warm but not corny. Reference one specific shared detail from history if appropriate. End with a clear ask.\n` +
      `Context: Days since last hangout: ${daysSinceLastHang ?? "unknown"}. ` +
      `Last hangout: ${lastPlace ?? "unknown"}, ${lastActivity ?? "unknown"}. ` +
      `Notes: ${notes ?? "none"}. ` +
      `Family: ${familyNotes ?? "none"}. ` +
      `Plan: ${placeName ?? "somewhere good"} on ${dateStr}, ${durationMinutes ?? 90}.  ` +
      `Vibe: ${vibe ?? "chill"}.\n` +
      `Output the message text only. No preamble, no quotes.`;

    const message = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 200,
      messages: [{ role: "user", content: prompt }],
    });

    const text = message.content[0]?.type === "text" ? message.content[0].text : "";

    if (invitationId) {
      // Verify ownership through hang before updating
      const [inv] = await db.select().from(invitations).where(eq(invitations.id, invitationId));
      if (inv) {
        const [hang] = await db
          .select()
          .from(hangs)
          .where(and(eq(hangs.id, inv.hangId), eq(hangs.hostUserId, userId)));
        if (hang) {
          await db
            .update(invitations)
            .set({ messageText: text })
            .where(eq(invitations.id, invitationId));
        }
      }
    }

    results.push({ invitationId, contactId, messageText: text });
  }

  res.json(results);
});

router.post("/claude/score-venue", requireAuth, async (req, res) => {
  const { name: _name, reviews, hours } = req.body as {
    name?: string;
    reviews?: string;
    hours?: string;
  };

  // Hardcoded prompt template per spec — do not paraphrase.
  const prompt =
    `Score this venue for a 90-min platonic hangout between two adult friends. Score 0-100:\n` +
    `- Quiet enough to hold a conversation without raising voice (0-30)\n` +
    `- Lingerable: staff won't push you out after one drink (0-20)  \n` +
    `- Not optimized for a different purpose (0-20)\n` +
    `- Seating that supports two people facing each other (0-15)\n` +
    `- Open at hangout-friendly times (0-15)\n` +
    `Return JSON only: { "score": int, "rationale": "one sentence", "best_time": "e.g. Saturday 2pm", "tags": ["quiet","afternoon"] }\n` +
    `Reviews: <<<${reviews ?? "No reviews provided"}>>>. Hours: <<<${hours ?? "Unknown"}>>>`;

  const message = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 300,
    messages: [{ role: "user", content: prompt }],
  });

  const text = message.content[0]?.type === "text" ? message.content[0].text : "{}";
  try {
    const parsed = JSON.parse(text.trim());
    res.json({
      score: parsed.score || 0,
      rationale: parsed.rationale || "",
      bestTime: parsed.best_time || "",
      tags: parsed.tags || [],
    });
  } catch {
    res.json({ score: 0, rationale: "Unable to score", bestTime: "", tags: [] });
  }
});

router.post("/claude/resolve-conflict", requireAuth, async (req, res) => {
  const { originalTime, alternateProposals, placeName } = req.body;

  const prompt = `You are helping a host resolve RSVP time conflicts for a hangout.

Original time: ${originalTime}
Venue: ${placeName || "TBD"}
Proposed alternates from invitees:
${alternateProposals.map((p: string, i: number) => `${i + 1}. ${p}`).join("\n")}

Suggest a single best resolution time that works for everyone, or explain the trade-off in 1-2 sentences.
Return JSON: { "suggestion": "time string", "reasoning": "one or two sentences" }`;

  const message = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 200,
    messages: [{ role: "user", content: prompt }],
  });

  const text = message.content[0]?.type === "text" ? message.content[0].text : "{}";
  try {
    const parsed = JSON.parse(text.trim());
    res.json({ suggestion: parsed.suggestion || "", reasoning: parsed.reasoning || "" });
  } catch {
    res.json({ suggestion: originalTime, reasoning: "Unable to process alternates." });
  }
});

export default router;
