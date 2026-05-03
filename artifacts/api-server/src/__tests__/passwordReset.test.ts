import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { db } from "@workspace/db";
import { users, passwordResetTokens } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

import app from "../app";
import { hashPassword, verifyPassword } from "../lib/auth";

let server: Server;
let baseUrl: string;
let userId: number;
const testEmail = `pwreset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
const originalPassword = "original-pass-12345";

before(async () => {
  await new Promise<void>((resolve, reject) => {
    server = app.listen(0, (err?: Error) => (err ? reject(err) : resolve()));
  });
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;

  const { salt, hash } = hashPassword(originalPassword);
  const [user] = await db
    .insert(users)
    .values({
      email: testEmail,
      name: "Reset Test",
      passwordSalt: salt,
      passwordHash: hash,
    })
    .returning();
  userId = user.id;
});

after(async () => {
  if (userId) {
    await db.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, userId));
    await db.delete(users).where(eq(users.id, userId));
  }
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

// We can't read the email body from outside, so we look up the most recent
// token for our user in the DB and reverse the hash by knowing what the
// route generated. We can't reverse SHA-256, but the route stores only the
// hash — so for testing the full flow we instead generate our own token,
// insert it, and assert the consume path works. The "request" path is
// covered by checking that a row appears.
test("forgot-password creates a single-use token row", async () => {
  const res = await fetch(`${baseUrl}/api/auth/password/forgot`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: testEmail }),
  });
  assert.equal(res.status, 200, "always 200");
  const rows = await db
    .select()
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.userId, userId));
  assert.ok(rows.length >= 1, "token row created");
  assert.ok(rows[0].expiresAt.getTime() > Date.now(), "token not expired");
  assert.equal(rows[0].usedAt, null, "token not yet used");
});

test("forgot-password returns 200 for unknown emails (no enumeration)", async () => {
  const res = await fetch(`${baseUrl}/api/auth/password/forgot`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: `nobody-${Date.now()}@example.test` }),
  });
  assert.equal(res.status, 200);
});

test("reset-password consumes a valid token and updates the password", async () => {
  // Insert a known token directly so we have the raw value.
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  await db.insert(passwordResetTokens).values({
    userId,
    tokenHash,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  });

  const newPassword = "brand-new-pass-67890";
  const res = await fetch(`${baseUrl}/api/auth/password/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: rawToken, password: newPassword }),
  });
  assert.equal(res.status, 200, "reset accepted");

  // Old password no longer works, new one does.
  const [updated] = await db.select().from(users).where(eq(users.id, userId));
  assert.ok(updated.passwordHash && updated.passwordSalt, "password persisted");
  assert.ok(
    !verifyPassword(originalPassword, updated.passwordSalt!, updated.passwordHash!),
    "old password rejected",
  );
  assert.ok(
    verifyPassword(newPassword, updated.passwordSalt!, updated.passwordHash!),
    "new password works",
  );

  // Token marked used, second consume fails.
  const second = await fetch(`${baseUrl}/api/auth/password/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: rawToken, password: "another-pass-12345" }),
  });
  assert.equal(second.status, 400, "single-use enforced");
});

test("reset-password rejects expired tokens", async () => {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  await db.insert(passwordResetTokens).values({
    userId,
    tokenHash,
    expiresAt: new Date(Date.now() - 60 * 1000),
  });

  const res = await fetch(`${baseUrl}/api/auth/password/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: rawToken, password: "valid-pass-12345" }),
  });
  assert.equal(res.status, 400);
  const body = (await res.json()) as { code?: string };
  assert.equal(body.code, "invalid_token");
});

test("reset-password rejects weak passwords", async () => {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  await db.insert(passwordResetTokens).values({
    userId,
    tokenHash,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  });

  const res = await fetch(`${baseUrl}/api/auth/password/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: rawToken, password: "short" }),
  });
  assert.equal(res.status, 400);
  const body = (await res.json()) as { code?: string };
  assert.equal(body.code, "weak_password");
});

test("validate endpoint reports valid + invalid tokens correctly", async () => {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  await db.insert(passwordResetTokens).values({
    userId,
    tokenHash,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  });

  const ok = await fetch(
    `${baseUrl}/api/auth/password/reset/validate?token=${encodeURIComponent(rawToken)}`,
  );
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { valid: true });

  const bad = await fetch(
    `${baseUrl}/api/auth/password/reset/validate?token=not-a-real-token`,
  );
  assert.equal(bad.status, 200);
  assert.deepEqual(await bad.json(), { valid: false });
});

test("public /reset-password GET shows form for valid token, expired page otherwise", async () => {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  await db.insert(passwordResetTokens).values({
    userId,
    tokenHash,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  });

  const ok = await fetch(`${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`);
  assert.equal(ok.status, 200);
  const html = await ok.text();
  assert.match(html, /Choose a new password/);
  assert.match(html, /name="password"/);

  const bad = await fetch(`${baseUrl}/reset-password?token=nope`);
  assert.equal(bad.status, 400);
  assert.match(await bad.text(), /no longer valid/);
});
