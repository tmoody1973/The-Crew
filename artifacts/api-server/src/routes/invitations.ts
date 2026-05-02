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
  const { hangId, contactId, messageText, channel } = req.body as {
    hangId: number;
    contactId: number;
    messageText?: string;
    channel?: "sms" | "email" | "phone" | "copy";
  };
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

async function getPublicInvitation(token: string) {
  const [inv] = await db.select().from(invitations).where(eq(invitations.rsvpToken, token));
  if (!inv) return null;
  const [hang] = await db.select().from(hangs).where(eq(hangs.id, inv.hangId));
  let hostName: string | null = null;
  if (hang) {
    const [host] = await db.select().from(users).where(eq(users.id, hang.hostUserId));
    hostName = host?.name ?? null;
  }
  return {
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
  };
}

async function submitRsvp(token: string, status: string, proposedAlternate?: string) {
  const [inv] = await db.select().from(invitations).where(eq(invitations.rsvpToken, token));
  if (!inv) return null;
  const [updated] = await db
    .update(invitations)
    .set({ status: status as "yes" | "no" | "maybe" | "proposed_other", proposedAlternate, respondedAt: new Date() })
    .where(eq(invitations.rsvpToken, token))
    .returning();
  return updated;
}

// Standard invitation token endpoint
router.get("/invitations/:token", async (req, res) => {
  const data = await getPublicInvitation(req.params.token);
  if (!data) {
    res.status(404).json({ error: "Invitation not found" });
    return;
  }
  res.json(data);
});

router.post("/invitations/:token/rsvp", async (req, res) => {
  const { status, proposedAlternate } = req.body as { status: string; proposedAlternate?: string };
  const updated = await submitRsvp(req.params.token, status, proposedAlternate);
  if (!updated) {
    res.status(404).json({ error: "Invitation not found" });
    return;
  }
  res.json(updated);
});

// Public RSVP alias routes at /r/:token and /r/:token/respond
router.get("/r/:token", async (req, res) => {
  const data = await getPublicInvitation(req.params.token);
  if (!data) {
    res.status(404).json({ error: "Invitation not found" });
    return;
  }
  res.json(data);
});

router.post("/r/:token/respond", async (req, res) => {
  const { status, proposedAlternate } = req.body as { status: string; proposedAlternate?: string };
  const updated = await submitRsvp(req.params.token, status, proposedAlternate);
  if (!updated) {
    res.status(404).json({ error: "Invitation not found" });
    return;
  }
  res.json(updated);
});

router.patch("/invitations/:id/message", async (req, res) => {
  const id = parseInt(req.params.id);
  const { messageText } = req.body as { messageText: string };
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
