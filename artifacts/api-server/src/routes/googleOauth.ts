import crypto from "node:crypto";
import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { hangs, invitations, contacts } from "@workspace/db/schema";
import { and, eq } from "drizzle-orm";
import { requireAuth, getUserId } from "../lib/auth";
import {
  GOOGLE_SCOPES,
  buildAuthorizeUrl,
  exchangeCode,
  getValidAccessToken,
  signState,
  storeTokensFromExchange,
  verifyState,
  type GoogleScope,
} from "../lib/googleOauth";
import { logger } from "../lib/logger";

const router: IRouter = Router();

// POST /auth/google/init — auth-gated. Mints an authorize URL the client
// can open in a browser/in-app browser. Pass scope + returnUrl in the body;
// we sign them into the OAuth `state` parameter so the callback knows which
// user + scope this round-trip belongs to and where to bounce back to.
router.post("/auth/google/init", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { scope, returnUrl } = req.body as {
    scope?: string;
    returnUrl?: string;
  };
  if (!scope || !GOOGLE_SCOPES.includes(scope as GoogleScope)) {
    res.status(400).json({ error: "Invalid or missing scope" });
    return;
  }
  if (!returnUrl || typeof returnUrl !== "string") {
    res.status(400).json({ error: "returnUrl is required" });
    return;
  }
  // Allowlist returnUrl strictly to:
  //  • the mobile app's deep-link schemes (mobile/exp/exps — any host);
  //  • our own web origins (the dev tunnel + prod domains we host on);
  //  • localhost for local development.
  // Anything else is rejected to prevent an authenticated open-redirect off
  // our domain via the OAuth callback.
  let parsed: URL;
  try {
    parsed = new URL(returnUrl);
  } catch {
    res.status(400).json({ error: "returnUrl is not a valid URL" });
    return;
  }
  const deepLinkSchemes = new Set(["mobile:", "exp:", "exps:"]);
  if (!deepLinkSchemes.has(parsed.protocol)) {
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      res.status(400).json({ error: "returnUrl scheme is not allowed" });
      return;
    }
    const allowedOrigins = new Set<string>();
    if (process.env.REPLIT_DEV_DOMAIN) {
      allowedOrigins.add(`https://${process.env.REPLIT_DEV_DOMAIN}`);
    }
    if (process.env.REPLIT_DOMAINS) {
      for (const d of process.env.REPLIT_DOMAINS.split(",")) {
        const t = d.trim();
        if (t) allowedOrigins.add(`https://${t}`);
      }
    }
    if (process.env.NODE_ENV !== "production") {
      // Dev convenience — Expo web at localhost:<port>.
      if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
        allowedOrigins.add(parsed.origin);
      }
    }
    if (!allowedOrigins.has(parsed.origin)) {
      res.status(400).json({ error: "returnUrl origin is not allowed" });
      return;
    }
  }
  const state = signState({
    userId,
    scope: scope as GoogleScope,
    returnUrl,
    nonce: crypto.randomBytes(12).toString("base64url"),
    exp: Math.floor(Date.now() / 1000) + 5 * 60,
  });
  const authorizeUrl = buildAuthorizeUrl(scope as GoogleScope, state);
  res.json({ authorizeUrl });
});

// GET /auth/google/callback — public. Google redirects here after the user
// approves/denies consent. We validate the state, exchange the code, store
// the encrypted tokens, then redirect back to the URL the client gave us
// in /init with `?google=connected&scope=…` (or `&google=error&reason=…`).
router.get("/auth/google/callback", async (req, res) => {
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const stateRaw = typeof req.query.state === "string" ? req.query.state : "";
  const errParam =
    typeof req.query.error === "string" ? req.query.error : null;

  const claims = verifyState(stateRaw);
  if (!claims) {
    res.status(400).send("Invalid or expired OAuth state");
    return;
  }

  const back = new URL(claims.returnUrl);
  back.searchParams.set("scope", claims.scope);

  if (errParam) {
    back.searchParams.set("google", "error");
    back.searchParams.set("reason", errParam);
    res.redirect(back.toString());
    return;
  }
  if (!code) {
    back.searchParams.set("google", "error");
    back.searchParams.set("reason", "missing_code");
    res.redirect(back.toString());
    return;
  }

  try {
    const exchange = await exchangeCode(code);
    await storeTokensFromExchange(claims.userId, claims.scope, exchange);
    back.searchParams.set("google", "connected");
    res.redirect(back.toString());
  } catch (err) {
    logger.warn({ err }, "Google OAuth exchange failed");
    // Don't leak raw internal error text to the client; map to a small
    // set of safe, opaque reason codes.
    const msg = err instanceof Error ? err.message : "";
    const reason = msg === "insufficient_scope"
      ? "insufficient_scope"
      : msg.includes("refresh_token")
        ? "missing_refresh_token"
        : "exchange_failed";
    back.searchParams.set("google", "error");
    back.searchParams.set("reason", reason);
    res.redirect(back.toString());
  }
});

// ── Proof actions ─────────────────────────────────────────────────────────

// POST /hangs/:id/push-to-google-calendar — creates an event on the user's
// primary Google Calendar and returns the hosted event URL.
router.post(
  "/hangs/:id/push-to-google-calendar",
  requireAuth,
  async (req, res) => {
    const userId = getUserId(req);
    const id = parseInt(String(req.params.id));
    const [hang] = await db
      .select()
      .from(hangs)
      .where(and(eq(hangs.id, id), eq(hangs.hostUserId, userId)));
    if (!hang) {
      res.status(404).json({ error: "Hang not found" });
      return;
    }
    if (!hang.scheduledAt) {
      res.status(400).json({ error: "Hang has no scheduled time yet" });
      return;
    }
    const accessToken = await getValidAccessToken(userId, "calendar");
    if (!accessToken) {
      res.status(400).json({ error: "Google Calendar is not connected" });
      return;
    }
    const start = new Date(hang.scheduledAt);
    const end = new Date(
      start.getTime() + (hang.durationMinutes ?? 90) * 60 * 1000,
    );
    const summary = hang.placeName
      ? `Hang at ${hang.placeName}`
      : "Hang (via The Crew)";
    const event = {
      summary,
      location: hang.placeAddress ?? undefined,
      description:
        hang.recapNote ??
        `A hang scheduled via The Crew. Vibe: ${hang.vibe ?? "chill"}.`,
      start: { dateTime: start.toISOString() },
      end: { dateTime: end.toISOString() },
    };
    const r = await fetch(
      "https://www.googleapis.com/calendar/v3/calendars/primary/events",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(event),
      },
    );
    if (!r.ok) {
      const txt = await r.text();
      logger.warn({ status: r.status, body: txt }, "Google Calendar API error");
      res
        .status(502)
        .json({ error: "Google Calendar API failed", detail: txt.slice(0, 300) });
      return;
    }
    const json = (await r.json()) as { id?: string; htmlLink?: string };
    res.json({ eventId: json.id ?? "", eventUrl: json.htmlLink ?? "" });
  },
);

// POST /invitations/:id/send-via-gmail — sends the invitation message
// from the host's own Gmail address to the contact's email.
router.post(
  "/invitations/:id/send-via-gmail",
  requireAuth,
  async (req, res) => {
    const userId = getUserId(req);
    const id = parseInt(String(req.params.id));
    const [inv] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, id));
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
    const [contact] = await db
      .select()
      .from(contacts)
      .where(eq(contacts.id, inv.contactId));
    if (!contact) {
      res.status(404).json({ error: "Contact not found" });
      return;
    }
    if (!contact.email) {
      res.status(400).json({ error: "Contact has no email address on file" });
      return;
    }
    const accessToken = await getValidAccessToken(userId, "gmail");
    if (!accessToken) {
      res.status(400).json({ error: "Gmail is not connected" });
      return;
    }
    const subject = "Want to hang?";
    const body =
      inv.messageText ??
      `Hey ${contact.name.split(" ")[0]}, want to grab some time together?`;
    const raw = [
      `To: ${contact.email}`,
      `Subject: ${subject}`,
      "Content-Type: text/plain; charset=UTF-8",
      "",
      body,
    ].join("\r\n");
    const encoded = Buffer.from(raw, "utf8")
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    const r = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ raw: encoded }),
      },
    );
    if (!r.ok) {
      const txt = await r.text();
      logger.warn({ status: r.status, body: txt }, "Gmail API error");
      res
        .status(502)
        .json({ error: "Gmail API failed", detail: txt.slice(0, 300) });
      return;
    }
    const json = (await r.json()) as { id?: string };
    // Mark the invite as sent so the dashboard reflects it.
    await db
      .update(invitations)
      .set({ status: "sent" })
      .where(eq(invitations.id, id));
    res.json({ messageId: json.id ?? "", sentTo: contact.email });
  },
);

// GET /integrations/google-contacts/list — pulls the user's Google contacts
// via the People API. Used by the "Import from Google" link on contact/new.
router.get(
  "/integrations/google-contacts/list",
  requireAuth,
  async (req, res) => {
    const userId = getUserId(req);
    const accessToken = await getValidAccessToken(userId, "contacts");
    if (!accessToken) {
      res.status(400).json({ error: "Google Contacts is not connected" });
      return;
    }
    const params = new URLSearchParams({
      pageSize: "200",
      personFields: "names,emailAddresses,phoneNumbers",
      sortOrder: "FIRST_NAME_ASCENDING",
    });
    const r = await fetch(
      `https://people.googleapis.com/v1/people/me/connections?${params.toString()}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!r.ok) {
      const txt = await r.text();
      logger.warn({ status: r.status, body: txt }, "Google People API error");
      res
        .status(502)
        .json({ error: "People API failed", detail: txt.slice(0, 300) });
      return;
    }
    const json = (await r.json()) as {
      connections?: Array<{
        names?: Array<{ displayName?: string }>;
        emailAddresses?: Array<{ value?: string }>;
        phoneNumbers?: Array<{ value?: string }>;
      }>;
    };
    const out = (json.connections ?? [])
      .map((p) => ({
        name: p.names?.[0]?.displayName ?? "",
        email: p.emailAddresses?.[0]?.value ?? null,
        phone: p.phoneNumbers?.[0]?.value ?? null,
      }))
      .filter((c) => c.name.length > 0 && (c.email || c.phone));
    res.json({ contacts: out });
  },
);

export default router;
