import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { users } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { hashPassword, verifyPassword, signSessionToken, requireAuth, getUserId } from "../lib/auth";

const router: IRouter = Router();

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

export default router;
