import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { userIntegrations, users } from "@workspace/db/schema";
import { and, eq } from "drizzle-orm";
import { requireAuth, getUserId } from "../lib/auth";
import {
  googleConnectionInfo,
  isGoogleIntegrationId,
  revokeGoogleToken,
  scopeForIntegrationId,
} from "../lib/googleOauth";

const router: IRouter = Router();

// Catalog of supported integrations. Server is the source of truth so that
// gating + validation cannot be spoofed by clients.
type Tier = "live" | "pro" | "impossible";
// kind:
//   user_action — user must complete a real handshake (device permission,
//                 deep-link availability, paywall purchase, OAuth flow).
//   infra       — server-managed (API key); always-on, not toggleable.
// oauth: when set, the row is connected via a server-mediated OAuth round-
//   trip rather than a device permission. Mobile clients call
//   /auth/google/init instead of /integrations/:id/connect for these.
interface CatalogEntry {
  id: string;
  tier: Tier;
  kind: "user_action" | "infra";
  oauth?: "google";
}

const CATALOG: CatalogEntry[] = [
  { id: "contacts", tier: "live", kind: "user_action" },
  { id: "sms", tier: "live", kind: "user_action" },
  { id: "calendar", tier: "live", kind: "user_action" },
  { id: "whatsapp", tier: "live", kind: "user_action" },
  { id: "revenuecat", tier: "live", kind: "user_action" },
  { id: "claude", tier: "live", kind: "infra" },
  { id: "google-places", tier: "live", kind: "infra" },
  { id: "google-calendar", tier: "live", kind: "user_action", oauth: "google" },
  { id: "google-gmail", tier: "live", kind: "user_action", oauth: "google" },
  { id: "google-contacts", tier: "live", kind: "user_action", oauth: "google" },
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
  // Pre-fetch fresh google connection info (decrypts metadata to surface
  // the connected Google account email — never leak the encrypted token blob).
  const googleInfo: Record<string, { email: string | null; connectedAt: Date | null }> = {};
  for (const entry of CATALOG) {
    if (entry.oauth !== "google") continue;
    const scope = scopeForIntegrationId(entry.id);
    if (!scope) continue;
    const info = await googleConnectionInfo(userId, scope);
    if (info.connected) {
      googleInfo[entry.id] = { email: info.email, connectedAt: info.connectedAt };
    }
  }
  res.json(
    CATALOG.map((entry) => {
      const row = byId.get(entry.id);
      // Infra integrations are always-on (server-side API keys). Surface
      // them as connected so the UI can render them as non-toggleable.
      const connected = entry.kind === "infra" ? true : Boolean(row);
      // Sanitize metadata: never expose the encrypted token blob to clients.
      // For Google rows, surface only the connected account email.
      let metadata: Record<string, unknown> | null = null;
      if (entry.oauth === "google") {
        const info = googleInfo[entry.id];
        metadata = info ? { email: info.email } : null;
      } else {
        metadata = (row?.metadata as Record<string, unknown> | undefined) ?? null;
      }
      return {
        id: entry.id,
        tier: entry.tier,
        kind: entry.kind,
        oauth: entry.oauth ?? null,
        connected,
        connectedAt: row?.connectedAt ?? null,
        metadata,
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
  if (entry.oauth === "google") {
    res.status(400).json({
      error:
        "OAuth integration: call POST /auth/google/init to start the OAuth flow instead",
    });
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

// DELETE /integrations/{id} — disconnect. For Google OAuth rows, also
// revoke the grant at Google so the user sees the access disappear from
// their Google account settings.
router.delete("/integrations/:id", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const id = String(req.params.id);
  const entry = findEntry(id);
  if (!entry) {
    res.status(404).json({ error: "Unknown integration" });
    return;
  }
  if (isGoogleIntegrationId(id)) {
    const scope = scopeForIntegrationId(id);
    if (scope) {
      // Best-effort revoke; we still drop the local row even if revoke fails
      // so the user is never stuck "connected" on our side.
      await revokeGoogleToken(userId, scope);
    }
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
