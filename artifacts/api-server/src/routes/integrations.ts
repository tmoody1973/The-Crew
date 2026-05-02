import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { userIntegrations, users } from "@workspace/db/schema";
import { and, eq } from "drizzle-orm";
import { requireAuth, getUserId } from "../lib/auth";

const router: IRouter = Router();

// Catalog of supported integrations. Server is the source of truth so that
// gating + validation cannot be spoofed by clients.
type Tier = "live" | "pro" | "impossible";
// kind:
//   user_action — user must complete a real handshake (device permission,
//                 deep-link availability, paywall purchase). Toggleable.
//   infra       — server-managed (API key); always-on, not toggleable.
interface CatalogEntry {
  id: string;
  tier: Tier;
  kind: "user_action" | "infra";
}

const CATALOG: CatalogEntry[] = [
  { id: "contacts", tier: "live", kind: "user_action" },
  { id: "sms", tier: "live", kind: "user_action" },
  { id: "calendar", tier: "live", kind: "user_action" },
  { id: "whatsapp", tier: "live", kind: "user_action" },
  { id: "revenuecat", tier: "live", kind: "user_action" },
  { id: "claude", tier: "live", kind: "infra" },
  { id: "google-places", tier: "live", kind: "infra" },
  { id: "bio-enrich", tier: "pro", kind: "user_action" },
  { id: "free-busy", tier: "pro", kind: "user_action" },
  { id: "voice", tier: "pro", kind: "user_action" },
  { id: "facebook", tier: "impossible", kind: "user_action" },
  { id: "instagram", tier: "impossible", kind: "user_action" },
  { id: "imessage-history", tier: "impossible", kind: "user_action" },
];

function findEntry(id: string): CatalogEntry | undefined {
  return CATALOG.find((e) => e.id === id);
}

// GET /integrations — list every integration in the catalog with the
// current user's connection state.
router.get("/integrations", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const rows = await db
    .select()
    .from(userIntegrations)
    .where(eq(userIntegrations.userId, userId));
  const byId = new Map(rows.map((r) => [r.integrationId, r]));
  res.json(
    CATALOG.map((entry) => {
      const row = byId.get(entry.id);
      // Infra integrations are always-on (server-side API keys). Surface
      // them as connected so the UI can render them as non-toggleable.
      const connected = entry.kind === "infra" ? true : Boolean(row);
      return {
        id: entry.id,
        tier: entry.tier,
        kind: entry.kind,
        connected,
        connectedAt: row?.connectedAt ?? null,
        metadata: row?.metadata ?? null,
      };
    }),
  );
});

// POST /integrations/{id}/connect — record that the user has connected an
// integration. The mobile client is responsible for first running any
// device-side permission flow (e.g. Contacts, Calendar) before calling this.
router.post("/integrations/:id/connect", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = String(req.params.id);
  const entry = findEntry(id);
  if (!entry) {
    res.status(404).json({ error: "Unknown integration" });
    return;
  }
  if (entry.tier === "impossible") {
    res.status(400).json({ error: "Integration is not available on this platform" });
    return;
  }
  if (entry.kind === "infra") {
    res.status(400).json({ error: "Server-managed integration cannot be toggled" });
    return;
  }
  if (entry.tier === "pro") {
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user?.proSubscriptionActive) {
      res.status(402).json({ error: "Pro subscription required" });
      return;
    }
  }
  const metadata =
    req.body && typeof req.body === "object" && req.body !== null
      ? ((req.body as { metadata?: Record<string, unknown> }).metadata ?? null)
      : null;

  // Upsert: insert if not present, otherwise update metadata.
  const [existing] = await db
    .select()
    .from(userIntegrations)
    .where(
      and(
        eq(userIntegrations.userId, userId),
        eq(userIntegrations.integrationId, id),
      ),
    );

  let row;
  if (existing) {
    [row] = await db
      .update(userIntegrations)
      .set({ metadata, connectedAt: new Date() })
      .where(eq(userIntegrations.id, existing.id))
      .returning();
  } else {
    [row] = await db
      .insert(userIntegrations)
      .values({ userId, integrationId: id, metadata })
      .returning();
  }
  res.json({
    id: row.integrationId,
    tier: entry.tier,
    kind: entry.kind,
    connected: true,
    connectedAt: row.connectedAt,
    metadata: row.metadata,
  });
});

// DELETE /integrations/{id} — disconnect.
router.delete("/integrations/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = String(req.params.id);
  const entry = findEntry(id);
  if (!entry) {
    res.status(404).json({ error: "Unknown integration" });
    return;
  }
  await db
    .delete(userIntegrations)
    .where(
      and(
        eq(userIntegrations.userId, userId),
        eq(userIntegrations.integrationId, id),
      ),
    );
  res.status(204).end();
});

export default router;
