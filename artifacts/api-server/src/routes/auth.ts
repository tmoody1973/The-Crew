import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { users } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { hashPassword, verifyPassword, signSessionToken, requireAuth, getUserId } from "../lib/auth";

const router: IRouter = Router();

// POST /auth/login — exchange email + password for a session token
router.post("/auth/login", async (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    res.status(400).json({ error: "email and password are required" });
    return;
  }
  const [user] = await db.select().from(users).where(eq(users.email, email));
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
