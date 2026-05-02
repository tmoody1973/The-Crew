import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { db } from "@workspace/db";
import { users } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

function resolveSessionSecret(): string {
  const fromEnv = process.env.SESSION_SECRET;
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "SESSION_SECRET environment variable is required (min 16 chars) in production",
    );
  }
  // Dev-only fallback so local tooling keeps working without env setup.
  // Never reachable in prod thanks to the guard above.
  return "dev-only-the-crew-secret-do-not-use-in-prod";
}

const SESSION_SECRET = resolveSessionSecret();
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30;

export interface AuthedRequest extends Request {
  userId: number;
}

function base64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64url(s: string): Buffer {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

export function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const useSalt = salt ?? base64url(crypto.randomBytes(16));
  const derived = crypto.scryptSync(password, useSalt, 64);
  return { salt: useSalt, hash: base64url(derived) };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash);
  const b = Buffer.from(expectedHash);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signSessionToken(userId: number): string {
  const payload = { userId, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS };
  const payloadStr = base64url(Buffer.from(JSON.stringify(payload)));
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(payloadStr).digest();
  return `${payloadStr}.${base64url(sig)}`;
}

export function verifySessionToken(token: string): { userId: number } | null {
  const [payloadStr, sigStr] = token.split(".");
  if (!payloadStr || !sigStr) return null;
  const expectedSig = crypto.createHmac("sha256", SESSION_SECRET).update(payloadStr).digest();
  const givenSig = fromBase64url(sigStr);
  if (expectedSig.length !== givenSig.length) return null;
  if (!crypto.timingSafeEqual(expectedSig, givenSig)) return null;
  try {
    const payload = JSON.parse(fromBase64url(payloadStr).toString("utf8")) as {
      userId: number;
      exp: number;
    };
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return { userId: payload.userId };
  } catch {
    return null;
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const token = header.slice(7);
  const claims = verifySessionToken(token);
  if (!claims) {
    res.status(401).json({ error: "Invalid or expired session" });
    return;
  }
  const [user] = await db.select().from(users).where(eq(users.id, claims.userId));
  if (!user) {
    res.status(401).json({ error: "User not found" });
    return;
  }
  (req as AuthedRequest).userId = claims.userId;
  next();
}

export function getUserId(req: Request): number {
  const userId = (req as AuthedRequest).userId;
  if (!userId) throw new Error("getUserId called without requireAuth middleware");
  return userId;
}
