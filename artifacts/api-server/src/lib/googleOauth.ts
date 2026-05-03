import crypto from "node:crypto";
import { db } from "@workspace/db";
import { userIntegrations } from "@workspace/db/schema";
import { and, eq } from "drizzle-orm";
import { logger } from "./logger";

// ── Scope <-> integration id mapping ──────────────────────────────────────
const SCOPE_URLS: Record<GoogleScope, string> = {
  calendar: "https://www.googleapis.com/auth/calendar.events",
  gmail: "https://www.googleapis.com/auth/gmail.send",
  contacts: "https://www.googleapis.com/auth/contacts.readonly",
};

export type GoogleScope = "calendar" | "gmail" | "contacts";
export const GOOGLE_SCOPES: GoogleScope[] = ["calendar", "gmail", "contacts"];
export const GOOGLE_INTEGRATION_PREFIX = "google-";

export function integrationIdForScope(scope: GoogleScope): string {
  return `${GOOGLE_INTEGRATION_PREFIX}${scope}`;
}

export function scopeForIntegrationId(id: string): GoogleScope | null {
  if (!id.startsWith(GOOGLE_INTEGRATION_PREFIX)) return null;
  const tail = id.slice(GOOGLE_INTEGRATION_PREFIX.length);
  return GOOGLE_SCOPES.includes(tail as GoogleScope) ? (tail as GoogleScope) : null;
}

export function isGoogleIntegrationId(id: string): boolean {
  return scopeForIntegrationId(id) !== null;
}

// ── Env wiring ────────────────────────────────────────────────────────────
function clientId(): string {
  const v = process.env.GOOGLE_OAUTH_CLIENT_ID;
  if (!v) throw new Error("GOOGLE_OAUTH_CLIENT_ID is not set");
  return v;
}
function clientSecret(): string {
  const v = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  if (!v) throw new Error("GOOGLE_OAUTH_CLIENT_SECRET is not set");
  return v;
}
function encKey(): Buffer {
  const v = process.env.GOOGLE_OAUTH_TOKEN_ENC_KEY;
  if (!v) throw new Error("GOOGLE_OAUTH_TOKEN_ENC_KEY is not set");
  const buf = Buffer.from(v, "base64");
  if (buf.length !== 32) {
    throw new Error("GOOGLE_OAUTH_TOKEN_ENC_KEY must decode to exactly 32 bytes");
  }
  return buf;
}
function sessionSecret(): string {
  const v = process.env.SESSION_SECRET;
  if (v && v.length >= 16) return v;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET is required in production");
  }
  return "dev-only-the-crew-secret-do-not-use-in-prod";
}

// Single, stable callback URL — Google's redirect_uri allowlist is exact-match.
// In production (deployed) we must use the deployment's public domain from
// REPLIT_DOMAINS. REPLIT_DEV_DOMAIN can still be present in deployments, so
// we explicitly ignore it when REPLIT_DEPLOYMENT is set, otherwise Google
// rejects the callback with a redirect_uri_mismatch.
let loggedRedirectUri = false;
export function googleRedirectUri(): string {
  const explicit = process.env.GOOGLE_OAUTH_REDIRECT_URI;
  let chosen: string;
  let source: string;
  if (explicit) {
    chosen = explicit;
    source = "GOOGLE_OAUTH_REDIRECT_URI";
  } else {
    const isDeployed = !!process.env.REPLIT_DEPLOYMENT;
    if (isDeployed) {
      const prod = process.env.REPLIT_DOMAINS?.split(",")[0]?.trim();
      if (!prod) {
        throw new Error(
          "Cannot determine Google OAuth redirect URI in deployment: " +
            "REPLIT_DOMAINS is empty. Set GOOGLE_OAUTH_REDIRECT_URI or ensure " +
            "the deployment exposes REPLIT_DOMAINS.",
        );
      }
      chosen = `https://${prod}/api/auth/google/callback`;
      source = "REPLIT_DOMAINS (deployment)";
    } else {
      const dev = process.env.REPLIT_DEV_DOMAIN;
      if (dev) {
        chosen = `https://${dev}/api/auth/google/callback`;
        source = "REPLIT_DEV_DOMAIN";
      } else {
        const prod = process.env.REPLIT_DOMAINS?.split(",")[0]?.trim();
        if (!prod) {
          throw new Error("Could not determine Google OAuth redirect URI");
        }
        chosen = `https://${prod}/api/auth/google/callback`;
        source = "REPLIT_DOMAINS";
      }
    }
  }
  if (!loggedRedirectUri) {
    loggedRedirectUri = true;
    logger.info(
      { redirectUri: chosen, source },
      "Google OAuth redirect URI resolved",
    );
  }
  return chosen;
}

// ── AES-256-GCM helpers ───────────────────────────────────────────────────
interface CipherBlob {
  iv: string; // base64
  tag: string; // base64
  enc: string; // base64
}

function aesEncrypt(plaintext: string): CipherBlob {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encKey(), iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    enc: enc.toString("base64"),
  };
}

function aesDecrypt(payload: CipherBlob): string {
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    encKey(),
    Buffer.from(payload.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(payload.tag, "base64"));
  const dec = Buffer.concat([
    decipher.update(Buffer.from(payload.enc, "base64")),
    decipher.final(),
  ]);
  return dec.toString("utf8");
}

interface PlainTokens {
  refreshToken: string;
  accessToken: string;
  expiresAt: number; // ms epoch
}

interface StoredMeta extends CipherBlob {
  email: string | null;
  grantedScopes: string[];
  [k: string]: unknown;
}

function encryptTokens(p: PlainTokens): CipherBlob {
  return aesEncrypt(JSON.stringify(p));
}

function decryptTokens(m: StoredMeta): PlainTokens {
  return JSON.parse(aesDecrypt(m)) as PlainTokens;
}

// ── State signing for OAuth round-trip ────────────────────────────────────
export interface StatePayload {
  userId: number;
  scope: GoogleScope;
  returnUrl: string;
  nonce: string;
  exp: number; // unix seconds
}

function b64url(buf: Buffer): string {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromB64url(s: string): Buffer {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

export function signState(payload: StatePayload): string {
  const json = JSON.stringify(payload);
  const body = b64url(Buffer.from(json, "utf8"));
  const sig = b64url(
    crypto.createHmac("sha256", sessionSecret()).update(body).digest(),
  );
  return `${body}.${sig}`;
}

export function verifyState(token: string): StatePayload | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = b64url(
    crypto.createHmac("sha256", sessionSecret()).update(body).digest(),
  );
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  if (a.length !== b.length) return null;
  if (!crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(fromB64url(body).toString("utf8")) as StatePayload;
    if (!parsed.userId || !parsed.scope || !parsed.returnUrl) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (!GOOGLE_SCOPES.includes(parsed.scope)) return null;
    return parsed;
  } catch {
    return null;
  }
}

// ── Google OAuth URL builders ─────────────────────────────────────────────
export function buildAuthorizeUrl(scope: GoogleScope, state: string): string {
  const params = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: googleRedirectUri(),
    response_type: "code",
    // openid + email gives us the user's Google account email back via
    // id_token without needing an extra userinfo round-trip.
    scope: ["openid", "email", SCOPE_URLS[scope]].join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

interface ExchangeResult {
  refreshToken?: string;
  accessToken: string;
  expiresIn: number;
  idToken?: string;
  scope: string;
}

export async function exchangeCode(code: string): Promise<ExchangeResult> {
  const body = new URLSearchParams({
    code,
    client_id: clientId(),
    client_secret: clientSecret(),
    redirect_uri: googleRedirectUri(),
    grant_type: "authorization_code",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) {
    throw new Error(`Google token exchange failed: ${res.status}`);
  }
  const json = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    id_token?: string;
    scope?: string;
  };
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresIn: json.expires_in ?? 3600,
    idToken: json.id_token,
    scope: json.scope ?? "",
  };
}

function emailFromIdToken(idToken: string | undefined): string | null {
  if (!idToken) return null;
  try {
    const [, payload] = idToken.split(".");
    if (!payload) return null;
    const json = JSON.parse(fromB64url(payload).toString("utf8")) as {
      email?: string;
    };
    return typeof json.email === "string" ? json.email : null;
  } catch {
    return null;
  }
}

// ── Storage / refresh / revoke ────────────────────────────────────────────
async function readRow(userId: number, scope: GoogleScope) {
  const integrationId = integrationIdForScope(scope);
  const [row] = await db
    .select()
    .from(userIntegrations)
    .where(
      and(
        eq(userIntegrations.userId, userId),
        eq(userIntegrations.integrationId, integrationId),
      ),
    );
  return row ?? null;
}

export async function storeTokensFromExchange(
  userId: number,
  scope: GoogleScope,
  exchange: ExchangeResult,
): Promise<void> {
  if (!exchange.refreshToken) {
    throw new Error(
      "Google did not return a refresh_token — the user must revoke prior access in their Google account and try again.",
    );
  }
  // Refuse to mark this integration "connected" if Google didn't actually
  // grant the scope we asked for. Otherwise the UI happily shows it as
  // linked but every downstream call returns 403 INSUFFICIENT_SCOPE.
  const granted = exchange.scope ? exchange.scope.split(" ") : [];
  if (!granted.includes(SCOPE_URLS[scope])) {
    throw new Error("insufficient_scope");
  }
  const tokens: PlainTokens = {
    refreshToken: exchange.refreshToken,
    accessToken: exchange.accessToken,
    expiresAt: Date.now() + exchange.expiresIn * 1000,
  };
  const enc = encryptTokens(tokens);
  const meta: StoredMeta = {
    ...enc,
    email: emailFromIdToken(exchange.idToken),
    grantedScopes: exchange.scope ? exchange.scope.split(" ") : [],
  };
  const integrationId = integrationIdForScope(scope);
  const existing = await readRow(userId, scope);
  if (existing) {
    await db
      .update(userIntegrations)
      .set({ metadata: meta, connectedAt: new Date() })
      .where(eq(userIntegrations.id, existing.id));
  } else {
    await db
      .insert(userIntegrations)
      .values({ userId, integrationId, metadata: meta });
  }
}

export interface GoogleConnection {
  connected: boolean;
  email: string | null;
  connectedAt: Date | null;
}

export async function googleConnectionInfo(
  userId: number,
  scope: GoogleScope,
): Promise<GoogleConnection> {
  const row = await readRow(userId, scope);
  if (!row || !row.metadata) {
    return { connected: false, email: null, connectedAt: null };
  }
  const meta = row.metadata as unknown as StoredMeta;
  return {
    connected: true,
    email: meta.email ?? null,
    connectedAt: row.connectedAt,
  };
}

// Returns a non-expired access token, refreshing via Google if needed.
// Returns null if the user has no stored credentials for this scope or the
// refresh failed (caller should treat as "not connected").
export async function getValidAccessToken(
  userId: number,
  scope: GoogleScope,
  options: { forceRefresh?: boolean } = {},
): Promise<string | null> {
  const row = await readRow(userId, scope);
  if (!row || !row.metadata) return null;
  const meta = row.metadata as unknown as StoredMeta;
  let plain: PlainTokens;
  try {
    plain = decryptTokens(meta);
  } catch {
    return null;
  }
  // 5-minute skew so callers never get a token that expires mid-flight.
  // forceRefresh bypasses the cache when an upstream call returned 401.
  if (!options.forceRefresh && plain.expiresAt - Date.now() > 5 * 60 * 1000) {
    return plain.accessToken;
  }
  const body = new URLSearchParams({
    refresh_token: plain.refreshToken,
    client_id: clientId(),
    client_secret: clientSecret(),
    grant_type: "refresh_token",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };
  const next: PlainTokens = {
    refreshToken: json.refresh_token ?? plain.refreshToken,
    accessToken: json.access_token,
    expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000,
  };
  const enc = encryptTokens(next);
  const newMeta: StoredMeta = {
    ...enc,
    email: meta.email,
    grantedScopes: meta.grantedScopes,
  };
  await db
    .update(userIntegrations)
    .set({ metadata: newMeta })
    .where(eq(userIntegrations.id, row.id));
  return next.accessToken;
}

// Wraps a Google API call so that a 401 response triggers exactly one
// forced token refresh + retry before the error is surfaced. This handles
// the case where Google revokes/invalidates a token between our pre-flight
// expiry check and the actual API call (manual revoke, password reset,
// scope change). Returns the final Response (which may still be non-OK)
// or null if the user has no credentials for this scope.
export async function googleApiCall(
  userId: number,
  scope: GoogleScope,
  fn: (accessToken: string) => Promise<Response>,
): Promise<Response | null> {
  const token = await getValidAccessToken(userId, scope);
  if (!token) return null;
  const first = await fn(token);
  if (first.status !== 401) return first;
  // Drain the body so the underlying socket is freed before we retry.
  try { await first.arrayBuffer(); } catch { /* ignore */ }
  const refreshed = await getValidAccessToken(userId, scope, { forceRefresh: true });
  if (!refreshed) return first;
  return await fn(refreshed);
}

// Best-effort: revoke at Google so the grant disappears from the user's
// account settings, then let the caller delete the local row.
export async function revokeGoogleToken(
  userId: number,
  scope: GoogleScope,
): Promise<void> {
  const row = await readRow(userId, scope);
  if (!row || !row.metadata) return;
  let plain: PlainTokens;
  try {
    plain = decryptTokens(row.metadata as unknown as StoredMeta);
  } catch {
    return;
  }
  // Revoking the refresh token revokes the entire grant on Google's side.
  // Failures here are non-fatal (the caller will still delete our local
  // row) but we log them so a consistent stream of failures is visible to
  // operators rather than silently dropped.
  try {
    const r = await fetch(
      `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(plain.refreshToken)}`,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
      },
    );
    if (!r.ok) {
      const body = await r.text().catch(() => "");
      logger.warn(
        { userId, scope, status: r.status, body: body.slice(0, 300) },
        "Google token revoke returned non-OK",
      );
    }
  } catch (err) {
    logger.warn({ userId, scope, err }, "Google token revoke threw");
  }
}
