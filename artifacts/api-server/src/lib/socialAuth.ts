import crypto from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { logger } from "./logger";

// ── Google ID token verification ──────────────────────────────────────────
// We accept Google ID tokens minted for *any* of our auth-flow client IDs
// so the same backend works for iOS, Android, and Web Expo builds (each
// uses a separate OAuth client). The list is comma-separated.
//
// Falls back to the integration client id (GOOGLE_OAUTH_CLIENT_ID) so
// local dev keeps working without a second secret.
function googleAudiences(): string[] {
  const fromAuth = process.env.GOOGLE_AUTH_CLIENT_IDS;
  const list = (fromAuth ?? process.env.GOOGLE_OAUTH_CLIENT_ID ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list;
}

const googleClient = new OAuth2Client();

export interface VerifiedSocialIdentity {
  subject: string;
  email: string | null;
  name: string | null;
}

export async function verifyGoogleIdToken(
  idToken: string,
): Promise<VerifiedSocialIdentity> {
  const audiences = googleAudiences();
  if (audiences.length === 0) {
    throw new Error("No Google auth client IDs configured");
  }
  const ticket = await googleClient.verifyIdToken({
    idToken,
    audience: audiences,
  });
  const payload = ticket.getPayload();
  if (!payload) throw new Error("Google id_token had no payload");
  if (!payload.sub) throw new Error("Google id_token missing sub");
  if (!payload.email) throw new Error("Google id_token missing email");
  if (payload.email_verified === false) {
    throw new Error("Google account email is not verified");
  }
  return {
    subject: payload.sub,
    email: payload.email.toLowerCase(),
    name: typeof payload.name === "string" ? payload.name : null,
  };
}

// ── Apple ID token verification ───────────────────────────────────────────
// Apple's Sign in with Apple issues a JWT signed with one of its rotating
// RSA keys, served at https://appleid.apple.com/auth/keys. We cache the
// JWKS for an hour and verify the signature manually using node's crypto
// (avoiding an extra dependency).
const APPLE_JWKS_URL = "https://appleid.apple.com/auth/keys";
const APPLE_ISSUER = "https://appleid.apple.com";

interface AppleJwk {
  kid: string;
  kty: string;
  n: string;
  e: string;
  alg: string;
  use: string;
}

let appleJwksCache: { fetchedAt: number; keys: AppleJwk[] } | null = null;
const APPLE_JWKS_TTL_MS = 60 * 60 * 1000;

async function getAppleJwks(force = false): Promise<AppleJwk[]> {
  if (
    !force &&
    appleJwksCache &&
    Date.now() - appleJwksCache.fetchedAt < APPLE_JWKS_TTL_MS
  ) {
    return appleJwksCache.keys;
  }
  const res = await fetch(APPLE_JWKS_URL);
  if (!res.ok) throw new Error(`Apple JWKS fetch failed: ${res.status}`);
  const json = (await res.json()) as { keys: AppleJwk[] };
  appleJwksCache = { fetchedAt: Date.now(), keys: json.keys };
  return json.keys;
}

function fromB64url(s: string): Buffer {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

function appleAudiences(): string[] {
  const v = process.env.APPLE_AUTH_AUDIENCES;
  return (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

interface AppleIdTokenPayload {
  iss?: string;
  sub?: string;
  aud?: string | string[];
  exp?: number;
  iat?: number;
  email?: string;
  email_verified?: boolean | "true" | "false";
}

interface AppleIdTokenHeader {
  kid?: string;
  alg?: string;
}

export async function verifyAppleIdToken(
  idToken: string,
  fallbackName?: string | null,
): Promise<VerifiedSocialIdentity> {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Malformed Apple id_token");
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(
    fromB64url(headerB64).toString("utf8"),
  ) as AppleIdTokenHeader;
  const payload = JSON.parse(
    fromB64url(payloadB64).toString("utf8"),
  ) as AppleIdTokenPayload;

  if (header.alg !== "RS256") throw new Error("Unexpected Apple JWT alg");
  if (!header.kid) throw new Error("Apple JWT missing kid");

  let keys = await getAppleJwks();
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    // Apple may have rotated keys since we last cached.
    keys = await getAppleJwks(true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) throw new Error("Apple signing key not found");

  const publicKey = crypto.createPublicKey({
    key: { kty: jwk.kty, n: jwk.n, e: jwk.e },
    format: "jwk",
  });
  const signed = `${headerB64}.${payloadB64}`;
  const ok = crypto.verify(
    "RSA-SHA256",
    Buffer.from(signed, "utf8"),
    publicKey,
    fromB64url(sigB64),
  );
  if (!ok) throw new Error("Apple JWT signature invalid");

  if (payload.iss !== APPLE_ISSUER) throw new Error("Bad Apple iss");
  const now = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < now) throw new Error("Apple JWT expired");

  const allowed = appleAudiences();
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud ?? ""];
  if (allowed.length > 0) {
    const intersects = aud.some((a) => allowed.includes(a));
    if (!intersects) throw new Error("Apple JWT aud not allowed");
  } else if (process.env.NODE_ENV === "production") {
    throw new Error(
      "APPLE_AUTH_AUDIENCES env var is required to verify Apple id_tokens in production",
    );
  } else {
    logger.warn(
      { aud },
      "APPLE_AUTH_AUDIENCES not set — accepting Apple JWT without audience check (dev only)",
    );
  }

  if (!payload.sub) throw new Error("Apple JWT missing sub");
  // Apple only returns email on the *first* sign-in (and only when the user
  // chose to share it). For returning sign-ins we identify the user by the
  // stable `sub` and tolerate a missing email here — the caller will look
  // up the existing row by (provider, subject).
  return {
    subject: payload.sub,
    email: payload.email ? payload.email.toLowerCase() : null,
    name: fallbackName?.trim() || null,
  };
}
