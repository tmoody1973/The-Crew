// Server-side contract for the hang-detail SET DATE / RESCHEDULE control
// (task #31). Supplements the Playwright UI spec at
// tests/e2e/specs/hangSetDateReschedule.spec.ts.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { db } from "@workspace/db";
import { users, contacts, hangs, invitations } from "@workspace/db/schema";
import { eq, inArray } from "drizzle-orm";

import app from "../app";
import { hashPassword } from "../lib/auth";

let server: Server;
let baseUrl: string;
let token: string;
let userId: number;
let contactId: number;
const createdHangIds: number[] = [];

const testEmail = `set-date-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
const testPassword = "test-password-12345";

function authHeaders() {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  } as const;
}

async function createHang(opts: { scheduledAt?: string | null }) {
  const res = await fetch(`${baseUrl}/api/hangs`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      contactIds: [contactId],
      placeName: "Test Spot",
      durationMinutes: 90,
      vibe: "chill",
      ...(opts.scheduledAt !== undefined ? { scheduledAt: opts.scheduledAt } : {}),
    }),
  });
  assert.equal(res.status, 201);
  const hang = (await res.json()) as { id: number; scheduledAt: string | null; status: string };
  createdHangIds.push(hang.id);
  return hang;
}

async function getHang(id: number) {
  const res = await fetch(`${baseUrl}/api/hangs/${id}`, { headers: authHeaders() });
  assert.equal(res.status, 200);
  return (await res.json()) as { id: number; scheduledAt: string | null; status: string };
}

async function patchHang(id: number, body: Record<string, unknown>) {
  return fetch(`${baseUrl}/api/hangs/${id}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
}

before(async () => {
  await new Promise<void>((resolve, reject) => {
    server = app.listen(0, (err?: Error) => (err ? reject(err) : resolve()));
  });
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;

  const { salt, hash } = hashPassword(testPassword);
  const [user] = await db
    .insert(users)
    .values({
      email: testEmail,
      name: "SetDate Test User",
      passwordSalt: salt,
      passwordHash: hash,
    })
    .returning();
  userId = user.id;

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: testEmail, password: testPassword }),
  });
  assert.equal(loginRes.status, 200);
  token = ((await loginRes.json()) as { token: string }).token;

  const contactRes = await fetch(`${baseUrl}/api/contacts`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ name: "Set-Date Buddy", tier: "inner_5" }),
  });
  assert.equal(contactRes.status, 201);
  contactId = ((await contactRes.json()) as { id: number }).id;
});

after(async () => {
  if (createdHangIds.length) {
    await db.delete(invitations).where(inArray(invitations.hangId, createdHangIds));
    await db.delete(hangs).where(inArray(hangs.id, createdHangIds));
  }
  if (userId) {
    const orphanHangs = await db.select().from(hangs).where(eq(hangs.hostUserId, userId));
    if (orphanHangs.length) {
      const ids = orphanHangs.map((h) => h.id);
      await db.delete(invitations).where(inArray(invitations.hangId, ids));
      await db.delete(hangs).where(inArray(hangs.id, ids));
    }
    await db.delete(contacts).where(eq(contacts.userId, userId));
    await db.delete(users).where(eq(users.id, userId));
  }
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  const { pool } = await import("@workspace/db");
  await pool.end();
});

test("PATCH /hangs/:id sets scheduledAt on a TBD hang and GET reflects it", async () => {
  const hang = await createHang({});
  assert.equal(hang.scheduledAt, null);

  const newScheduledAt = "2026-07-15T19:30:00.000Z";
  const patchRes = await patchHang(hang.id, { scheduledAt: newScheduledAt });
  assert.equal(patchRes.status, 200);
  const patched = (await patchRes.json()) as { scheduledAt: string | null };
  assert.equal(new Date(patched.scheduledAt as string).toISOString(), newScheduledAt);

  const refetched = await getHang(hang.id);
  assert.equal(new Date(refetched.scheduledAt as string).toISOString(), newScheduledAt);
});

test("PATCH /hangs/:id replaces scheduledAt on a hang that already has one", async () => {
  const hang = await createHang({ scheduledAt: "2026-08-01T18:00:00.000Z" });
  assert.ok(hang.scheduledAt);

  const newScheduledAt = "2026-08-03T20:15:00.000Z";
  const patchRes = await patchHang(hang.id, { scheduledAt: newScheduledAt });
  assert.equal(patchRes.status, 200);

  const refetched = await getHang(hang.id);
  assert.equal(new Date(refetched.scheduledAt as string).toISOString(), newScheduledAt);
});

test("GET /hangs/:id reports status='completed' after PATCH so the UI can hide the action row", async () => {
  const hang = await createHang({ scheduledAt: "2026-09-01T17:00:00.000Z" });
  const patchRes = await patchHang(hang.id, { status: "completed" });
  assert.equal(patchRes.status, 200);

  const refetched = await getHang(hang.id);
  assert.equal(refetched.status, "completed");
});

test("PATCH refuses status='cancelled'; cancel must go through POST /hangs/:id/cancel", async () => {
  const hang = await createHang({ scheduledAt: "2026-10-10T19:00:00.000Z" });

  const blockedPatch = await patchHang(hang.id, { status: "cancelled" });
  assert.equal(blockedPatch.status, 400);

  const cancelRes = await fetch(`${baseUrl}/api/hangs/${hang.id}/cancel`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ cancelledBy: "host" }),
  });
  assert.equal(cancelRes.status, 200);

  const refetched = await getHang(hang.id);
  assert.equal(refetched.status, "cancelled");
});
