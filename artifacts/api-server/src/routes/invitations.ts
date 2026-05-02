import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { invitations, hangs, contacts, users } from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";
import { requireAuth, getUserId } from "../lib/auth";

const router: IRouter = Router();

function generateToken(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

router.post("/invitations", requireAuth, async (req, res) => {
  const userId = getUserId(req);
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
  const [hang] = await db
    .select()
    .from(hangs)
    .where(and(eq(hangs.id, hangId), eq(hangs.hostUserId, userId)));
  if (!hang) {
    res.status(404).json({ error: "Hang not found" });
    return;
  }
  const [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, contactId), eq(contacts.userId, userId)));
  if (!contact) {
    res.status(404).json({ error: "Contact not found" });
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

// Standard invitation token endpoint (public — token is the auth)
router.get("/invitations/:token", async (req, res) => {
  const data = await getPublicInvitation(String(req.params.token));
  if (!data) {
    res.status(404).json({ error: "Invitation not found" });
    return;
  }
  res.json(data);
});

router.post("/invitations/:token/rsvp", async (req, res) => {
  const { status, proposedAlternate } = req.body as { status: string; proposedAlternate?: string };
  const updated = await submitRsvp(String(req.params.token), status, proposedAlternate);
  if (!updated) {
    res.status(404).json({ error: "Invitation not found" });
    return;
  }
  res.json(updated);
});

// Public RSVP alias routes at /r/:token and /r/:token/respond (per spec)
router.get("/r/:token", async (req, res) => {
  const data = await getPublicInvitation(String(req.params.token));
  if (!data) {
    res.status(404).json({ error: "Invitation not found" });
    return;
  }
  res.json(data);
});

router.post("/r/:token/respond", async (req, res) => {
  const { status, proposedAlternate } = req.body as { status: string; proposedAlternate?: string };
  const updated = await submitRsvp(String(req.params.token), status, proposedAlternate);
  if (!updated) {
    res.status(404).json({ error: "Invitation not found" });
    return;
  }
  res.json(updated);
});

router.patch("/invitations/:id/message", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const { messageText } = req.body as { messageText: string };
  // Verify ownership through hang
  const [inv] = await db.select().from(invitations).where(eq(invitations.id, id));
  if (!inv) {
    res.status(404).json({ error: "Invitation not found" });
    return;
  }
  const [hang] = await db
    .select()
    .from(hangs)
    .where(and(eq(hangs.id, inv.hangId), eq(hangs.hostUserId, userId)));
  if (!hang) {
    res.status(403).json({ error: "Not authorized" });
    return;
  }
  const [updated] = await db
    .update(invitations)
    .set({ messageText })
    .where(eq(invitations.id, id))
    .returning();
  res.json(updated);
});

router.patch("/invitations/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [inv] = await db.select().from(invitations).where(eq(invitations.id, id));
  if (!inv) {
    res.status(404).json({ error: "Invitation not found" });
    return;
  }
  const [hang] = await db
    .select()
    .from(hangs)
    .where(and(eq(hangs.id, inv.hangId), eq(hangs.hostUserId, userId)));
  if (!hang) {
    res.status(403).json({ error: "Not authorized" });
    return;
  }
  const { messageText, channel, status } = req.body as Partial<{
    messageText: string;
    channel: "sms" | "email" | "phone" | "copy";
    status: "drafted" | "sent" | "yes" | "no" | "maybe" | "proposed_other";
  }>;
  const [updated] = await db
    .update(invitations)
    .set({ messageText, channel, status })
    .where(eq(invitations.id, id))
    .returning();
  res.json(updated);
});

router.delete("/invitations/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = parseInt(String(req.params.id));
  const [inv] = await db.select().from(invitations).where(eq(invitations.id, id));
  if (!inv) {
    res.status(404).json({ error: "Invitation not found" });
    return;
  }
  const [hang] = await db
    .select()
    .from(hangs)
    .where(and(eq(hangs.id, inv.hangId), eq(hangs.hostUserId, userId)));
  if (!hang) {
    res.status(403).json({ error: "Not authorized" });
    return;
  }
  await db.delete(invitations).where(eq(invitations.id, id));
  res.status(204).send();
});

export default router;
