import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { invitations, hangs, contacts, users } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const router: IRouter = Router();

function generateToken(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

function daysSince(date: Date | null | undefined): number | null {
  if (!date) return null;
  return Math.floor((Date.now() - new Date(date).getTime()) / (1000 * 60 * 60 * 24));
}

router.post("/invitations", async (req, res) => {
  const { hangId, contactId, messageText, channel } = req.body;
  if (!hangId || !contactId) {
    res.status(400).json({ error: "hangId and contactId are required" });
    return;
  }
  const [inv] = await db
    .insert(invitations)
    .values({ hangId, contactId, messageText, channel: channel || "sms", rsvpToken: generateToken(), status: "drafted" })
    .returning();
  res.status(201).json(inv);
});

router.get("/invitations/:token", async (req, res) => {
  const { token } = req.params;
  const [inv] = await db.select().from(invitations).where(eq(invitations.rsvpToken, token));
  if (!inv) {
    res.status(404).json({ error: "Invitation not found" });
    return;
  }
  const [hang] = await db.select().from(hangs).where(eq(hangs.id, inv.hangId));
  let hostName: string | null = null;
  if (hang) {
    const [host] = await db.select().from(users).where(eq(users.id, hang.hostUserId));
    hostName = host?.name ?? null;
  }
  res.json({
    id: inv.id,
    rsvpToken: inv.rsvpToken,
    messageText: inv.messageText,
    status: inv.status,
    proposedAlternate: inv.proposedAlternate,
    hostName,
    placeName: hang?.placeName ?? null,
    placeAddress: hang?.placeAddress ?? null,
    scheduledAt: hang?.scheduledAt ?? null,
    durationMinutes: hang?.durationMinutes ?? null,
    vibe: hang?.vibe ?? null,
  });
});

router.post("/invitations/:token/rsvp", async (req, res) => {
  const { token } = req.params;
  const { status, proposedAlternate } = req.body;
  const [inv] = await db.select().from(invitations).where(eq(invitations.rsvpToken, token));
  if (!inv) {
    res.status(404).json({ error: "Invitation not found" });
    return;
  }
  const [updated] = await db
    .update(invitations)
    .set({ status, proposedAlternate, respondedAt: new Date() })
    .where(eq(invitations.rsvpToken, token))
    .returning();
  res.json(updated);
});

router.patch("/invitations/:id/message", async (req, res) => {
  const id = parseInt(req.params.id);
  const { messageText } = req.body;
  const [updated] = await db
    .update(invitations)
    .set({ messageText })
    .where(eq(invitations.id, id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Invitation not found" });
    return;
  }
  res.json(updated);
});

export default router;
