import crypto from "node:crypto";
import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { users, passwordResetTokens } from "@workspace/db/schema";
import { and, eq, gt, isNull } from "drizzle-orm";
import { hashPassword, verifyPassword, signSessionToken, requireAuth, getUserId } from "../lib/auth";
import { sendEmail, passwordResetUrl, renderPasswordResetEmail } from "../lib/email";
import { logger } from "../lib/logger";
import { verifyGoogleIdToken, verifyAppleIdToken, type VerifiedSocialIdentity } from "../lib/socialAuth";

const router: IRouter = Router();

// ── Password reset rate limiting ────────────────────────────────────────────
// Single-process in-memory buckets. Plenty for our scale (one node, low
// traffic). If we ever scale horizontally we can swap this for Redis without
// changing the call sites.
const RESET_TOKEN_TTL_MINUTES = 30;
const PER_EMAIL_LIMIT = 3; // requests per window per email
const PER_IP_LIMIT = 10; // requests per window per IP
const RATE_WINDOW_MS = 60 * 60 * 1000; // 1 hour

const emailHits = new Map<string, number[]>();
const ipHits = new Map<string, number[]>();

function pruneAndPush(map: Map<string, number[]>, key: string, now: number): number {
  const arr = map.get(key) ?? [];
  const cutoff = now - RATE_WINDOW_MS;
  const fresh = arr.filter((t) => t > cutoff);
  fresh.push(now);
  map.set(key, fresh);
  return fresh.length;
}

function clientIp(req: { ip?: string; socket?: { remoteAddress?: string } }): string {
  return req.ip || req.socket?.remoteAddress || "unknown";
}

// POST /auth/signup — create a new account and start a session
router.post("/auth/signup", async (req, res) => {
  const { email, password, name } = req.body as {
    email?: string;
    password?: string;
    name?: string;
  };

  const trimmedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const trimmedName = typeof name === "string" ? name.trim() : "";

  if (!trimmedEmail || !password || !trimmedName) {
    res.status(400).json({ error: "name, email, and password are required", code: "missing_fields" });
    return;
  }
  // RFC-5322-lite check: catches the obvious typos without overreaching.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    res.status(400).json({ error: "That email address doesn't look right.", code: "invalid_email" });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: "Password must be at least 8 characters.", code: "weak_password" });
    return;
  }
  if (trimmedName.length > 80) {
    res.status(400).json({ error: "Name is too long.", code: "invalid_name" });
    return;
  }

  const existing = await db.select().from(users).where(eq(users.email, trimmedEmail));
  if (existing.length > 0) {
    res.status(409).json({ error: "That email is already in use.", code: "email_in_use" });
    return;
  }

  const { salt, hash } = hashPassword(password);
  const [user] = await db
    .insert(users)
    .values({
      email: trimmedEmail,
      name: trimmedName,
      passwordSalt: salt,
      passwordHash: hash,
    })
    .returning();

  const token = signSessionToken(user.id);
  res.status(201).json({
    token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone,
      proSubscriptionActive: user.proSubscriptionActive,
    },
  });
});

// ── Social sign-in (Apple, Google) ─────────────────────────────────────────
// First-time sign-in creates a user row from the verified provider identity
// (no password). Returning users are matched by `(authProvider, authSubject)`
// first, falling back to email so a user who originally signed up with a
// password can also sign in via the matching social provider — the row is
// upgraded to record the provider linkage on first use.
function userResponseShape(u: typeof users.$inferSelect) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    phone: u.phone,
    proSubscriptionActive: u.proSubscriptionActive,
    growEnabled: u.growEnabled,
    growOnboardedAt: u.growOnboardedAt,
    lonelinessPromptDisabled: u.lonelinessPromptDisabled,
    lonelinessSnoozedUntil: u.lonelinessSnoozedUntil,
  };
}

class SocialAuthError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function findOrCreateSocialUser(
  provider: "google" | "apple",
  identity: VerifiedSocialIdentity,
) {
  // 1. Match by provider subject (the canonical, stable handle). This is
  // the only path Apple returning sign-ins can rely on, since Apple omits
  // the email on subsequent authorizations.
  const [bySubject] = await db
    .select()
    .from(users)
    .where(
      and(eq(users.authProvider, provider), eq(users.authSubject, identity.subject)),
    );
  if (bySubject) return bySubject;

  // From here on we are creating or linking a row, which requires an
  // email. For Apple this means a returning user whose original row was
  // never created/linked cannot be auto-resolved — surface a clear code
  // so the client can prompt the user to retry the first-time consent.
  if (!identity.email) {
    throw new SocialAuthError(
      "apple_no_email",
      "Apple did not share an email for this sign-in. Please remove this app from your Apple ID's signed-in apps and try again.",
    );
  }

  // 2. Fall back to email match — link the social identity to the
  // existing account so the user doesn't get a duplicate row.
  const [byEmail] = await db
    .select()
    .from(users)
    .where(eq(users.email, identity.email));
  if (byEmail) {
    const [linked] = await db
      .update(users)
      .set({
        authProvider: provider,
        authSubject: identity.subject,
        // Preserve their stored name; only adopt the provider's name if we
        // never had one (defensive — the column is NOT NULL so this should
        // not normally trigger).
        name: byEmail.name || identity.name || identity.email.split("@")[0],
      })
      .where(eq(users.id, byEmail.id))
      .returning();
    return linked;
  }

  // 3. Create a fresh row.
  const fallbackName = identity.name?.trim() || identity.email.split("@")[0];
  const [created] = await db
    .insert(users)
    .values({
      email: identity.email,
      name: fallbackName,
      authProvider: provider,
      authSubject: identity.subject,
    })
    .returning();
  return created;
}

router.post("/auth/oauth/google", async (req, res) => {
  const { idToken } = req.body as { idToken?: string };
  if (!idToken) {
    res.status(400).json({ error: "idToken is required", code: "missing_fields" });
    return;
  }
  let identity: VerifiedSocialIdentity;
  try {
    identity = await verifyGoogleIdToken(idToken);
  } catch (err) {
    logger.warn({ err }, "Google id_token verification failed");
    res.status(401).json({ error: "Could not verify Google sign-in.", code: "invalid_token" });
    return;
  }
  let user;
  try {
    user = await findOrCreateSocialUser("google", identity);
  } catch (err) {
    if (err instanceof SocialAuthError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    throw err;
  }
  const token = signSessionToken(user.id);
  res.status(200).json({ token, user: userResponseShape(user) });
});

router.post("/auth/oauth/apple", async (req, res) => {
  const { idToken, name } = req.body as { idToken?: string; name?: string };
  if (!idToken) {
    res.status(400).json({ error: "idToken is required", code: "missing_fields" });
    return;
  }
  let identity: VerifiedSocialIdentity;
  try {
    identity = await verifyAppleIdToken(idToken, name);
  } catch (err) {
    logger.warn({ err }, "Apple id_token verification failed");
    res.status(401).json({ error: "Could not verify Apple sign-in.", code: "invalid_token" });
    return;
  }
  let user;
  try {
    user = await findOrCreateSocialUser("apple", identity);
  } catch (err) {
    if (err instanceof SocialAuthError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    throw err;
  }
  const token = signSessionToken(user.id);
  res.status(200).json({ token, user: userResponseShape(user) });
});

// POST /auth/login — exchange email + password for a session token
router.post("/auth/login", async (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    res.status(400).json({ error: "email and password are required" });
    return;
  }
  // Normalize the lookup key the same way signup persists it, so users typing
  // "Tarik@TheCrew.app" (or with a stray space) can still sign in.
  const normalizedEmail = email.trim().toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.email, normalizedEmail));
  if (!user || !user.passwordHash || !user.passwordSalt) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  if (!verifyPassword(password, user.passwordSalt, user.passwordHash)) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  const token = signSessionToken(user.id);
  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone,
      proSubscriptionActive: user.proSubscriptionActive,
      growEnabled: user.growEnabled,
      growOnboardedAt: user.growOnboardedAt,
      lonelinessPromptDisabled: user.lonelinessPromptDisabled,
      lonelinessSnoozedUntil: user.lonelinessSnoozedUntil,
    },
  });
});

// GET /auth/me — current user from session
router.get("/auth/me", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json({
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    proSubscriptionActive: user.proSubscriptionActive,
    proSubscriptionExpiresAt: user.proSubscriptionExpiresAt,
    growEnabled: user.growEnabled,
    growOnboardedAt: user.growOnboardedAt,
    lonelinessPromptDisabled: user.lonelinessPromptDisabled,
    lonelinessSnoozedUntil: user.lonelinessSnoozedUntil,
  });
});

// PATCH /auth/me — update profile
router.patch("/auth/me", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { name, phone, address, password } = req.body as {
    name?: string;
    phone?: string;
    address?: string;
    password?: string;
  };
  const update: Record<string, unknown> = {};
  if (name !== undefined) update.name = name;
  if (phone !== undefined) update.phone = phone;
  if (address !== undefined) update.address = address;
  if (password) {
    const { salt, hash } = hashPassword(password);
    update.passwordSalt = salt;
    update.passwordHash = hash;
  }
  const [updated] = await db.update(users).set(update).where(eq(users.id, userId)).returning();
  res.json({
    id: updated.id,
    email: updated.email,
    name: updated.name,
    phone: updated.phone,
    proSubscriptionActive: updated.proSubscriptionActive,
  });
});

// POST /auth/pro/activate — RevenueCat webhook stub or client-side activation
router.post("/auth/pro/activate", requireAuth, async (req, res) => {
  const userId = getUserId(req);
  const { expiresAt } = req.body as { expiresAt?: string };
  const expiry = expiresAt ? new Date(expiresAt) : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const [updated] = await db
    .update(users)
    .set({ proSubscriptionActive: true, proSubscriptionExpiresAt: expiry })
    .where(eq(users.id, userId))
    .returning();
  res.json({
    proSubscriptionActive: updated.proSubscriptionActive,
    proSubscriptionExpiresAt: updated.proSubscriptionExpiresAt,
  });
});

// ── Password reset ─────────────────────────────────────────────────────────
// POST /auth/password/forgot — request a reset email
// Always returns 200 with the same body regardless of whether the email
// matches an account, to avoid leaking which addresses are registered
// (account enumeration). When the address does match we generate a
// single-use token, hash it, store the hash, and email the raw token
// embedded in a reset link to the user.
router.post("/auth/password/forgot", async (req, res) => {
  const now = Date.now();
  const ip = clientIp(req);
  const { email } = req.body as { email?: string };
  const normalizedEmail =
    typeof email === "string" ? email.trim().toLowerCase() : "";

  // Even malformed input gets a 200 — we don't want to differentiate.
  const ok = { ok: true } as const;

  // IP-level limit applies regardless of email validity so an attacker
  // can't burn through addresses from one host.
  const ipCount = pruneAndPush(ipHits, ip, now);
  if (ipCount > PER_IP_LIMIT) {
    logger.warn({ ip }, "password reset: ip rate limit");
    res.status(429).json({ error: "Too many requests, try again later." });
    return;
  }

  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    res.status(200).json(ok);
    return;
  }

  const emailCount = pruneAndPush(emailHits, normalizedEmail, now);
  if (emailCount > PER_EMAIL_LIMIT) {
    logger.warn({ email: normalizedEmail }, "password reset: email rate limit");
    // Still 200 to keep response uniform.
    res.status(200).json(ok);
    return;
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail));

  if (!user) {
    res.status(200).json(ok);
    return;
  }

  // Raw token: 32 bytes of entropy, base64url-encoded. Stored only as a
  // SHA-256 hash so a DB read is not sufficient to hijack the reset.
  const rawToken = crypto
    .randomBytes(32)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(now + RESET_TOKEN_TTL_MINUTES * 60 * 1000);

  await db.insert(passwordResetTokens).values({
    userId: user.id,
    tokenHash,
    expiresAt,
    requestIp: ip,
  });

  const resetUrl = passwordResetUrl(rawToken);
  const rendered = renderPasswordResetEmail({
    name: user.name,
    resetUrl,
    ttlMinutes: RESET_TOKEN_TTL_MINUTES,
  });

  try {
    await sendEmail({
      to: user.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });
  } catch (err) {
    // Don't surface the failure to the caller — same response shape — but
    // log loudly so ops can react.
    logger.error({ err, userId: user.id }, "password reset email failed");
  }

  res.status(200).json(ok);
});

// GET /auth/password/reset/validate?token=… — check token before showing form
router.get("/auth/password/reset/validate", async (req, res) => {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  if (!token) {
    res.status(400).json({ valid: false, error: "Missing token" });
    return;
  }
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const [row] = await db
    .select()
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.tokenHash, tokenHash),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, new Date()),
      ),
    );
  if (!row) {
    res.status(200).json({ valid: false });
    return;
  }
  res.status(200).json({ valid: true });
});

// POST /auth/password/reset — consume token and set a new password
router.post("/auth/password/reset", async (req, res) => {
  const { token, password } = req.body as {
    token?: string;
    password?: string;
  };
  if (!token || !password) {
    res.status(400).json({
      error: "token and password are required",
      code: "missing_fields",
    });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({
      error: "Password must be at least 8 characters.",
      code: "weak_password",
    });
    return;
  }
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const [row] = await db
    .select()
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.tokenHash, tokenHash),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, new Date()),
      ),
    );
  if (!row) {
    res.status(400).json({
      error: "This reset link is invalid or has expired. Request a new one.",
      code: "invalid_token",
    });
    return;
  }

  // Atomically mark the token used. If another request already consumed it
  // between our SELECT and UPDATE we abort to keep tokens single-use.
  const [marked] = await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(passwordResetTokens.id, row.id),
        isNull(passwordResetTokens.usedAt),
      ),
    )
    .returning();
  if (!marked) {
    res.status(400).json({
      error: "This reset link has already been used.",
      code: "invalid_token",
    });
    return;
  }

  const { salt, hash } = hashPassword(password);
  await db
    .update(users)
    .set({ passwordSalt: salt, passwordHash: hash })
    .where(eq(users.id, row.userId));

  // Invalidate any other outstanding tokens for this user — once they've
  // recovered access, older pending links should not work.
  await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(passwordResetTokens.userId, row.userId),
        isNull(passwordResetTokens.usedAt),
      ),
    );

  res.status(200).json({ ok: true });
});

export default router;
