import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { db } from "@workspace/db";
import { users, contacts, hangs, invitations, hangLogs } from "@workspace/db/schema";
import { eq, inArray } from "drizzle-orm";

import app from "../app";
import { hashPassword } from "../lib/auth";

let server: Server;
let baseUrl: string;
let token: string;
let userId: number;
let contactId: number;
let hangId: number;
const testEmail = `recap-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
const testPassword = "test-password-12345";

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
      name: "Recap Test User",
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
  assert.equal(loginRes.status, 200, "login should succeed");
  const loginBody = (await loginRes.json()) as { token: string };
  token = loginBody.token;
});

after(async () => {
  // Tear down the records we created so the test is repeatable against a
  // shared dev database. Order matters because of FK constraints.
  if (contactId) {
    await db.delete(hangLogs).where(eq(hangLogs.contactId, contactId));
  }
  if (hangId) {
    await db.delete(invitations).where(eq(invitations.hangId, hangId));
    await db.delete(hangs).where(eq(hangs.id, hangId));
  }
  if (contactId) {
    await db.delete(contacts).where(eq(contacts.id, contactId));
  }
  if (userId) {
    // Belt-and-suspenders: clear any orphans that share this user, then the user itself.
    const userHangs = await db.select().from(hangs).where(eq(hangs.hostUserId, userId));
    if (userHangs.length) {
      const ids = userHangs.map((h) => h.id);
      await db.delete(invitations).where(inArray(invitations.hangId, ids));
      await db.delete(hangs).where(inArray(hangs.id, ids));
    }
    await db.delete(contacts).where(eq(contacts.userId, userId));
    await db.delete(users).where(eq(users.id, userId));
  }
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  // Drizzle holds a pg pool that would otherwise keep the test process alive.
  const { pool } = await import("@workspace/db");
  await pool.end();
});

test("POST /hangs/:id/recap persists recapPhotoUrl on the hang", async () => {
  // 1. Create a contact for the test user.
  const contactRes = await fetch(`${baseUrl}/api/contacts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name: "Recap Buddy", tier: "inner_5" }),
  });
  assert.equal(contactRes.status, 201, "contact create should succeed");
  const contact = (await contactRes.json()) as { id: number };
  contactId = contact.id;

  // 2. Create a hang that invites the contact.
  const hangRes = await fetch(`${baseUrl}/api/hangs`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      contactIds: [contactId],
      placeName: "Test Diner",
      durationMinutes: 90,
      vibe: "chill",
    }),
  });
  assert.equal(hangRes.status, 201, "hang create should succeed");
  const hang = (await hangRes.json()) as { id: number };
  hangId = hang.id;

  // 3. Submit the recap with a photo URL — this is the field that previously
  //    drifted between client (`photoUrl`) and server (`recapPhotoUrl`).
  const photoUrl = "https://example.test/photos/recap-fixture.jpg";
  const recapRes = await fetch(`${baseUrl}/api/hangs/${hangId}/recap`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      durationMinutes: 90,
      recapNote: "Great catch-up over coffee.",
      recapPhotoUrl: photoUrl,
    }),
  });
  assert.equal(recapRes.status, 200, "recap submit should succeed");
  const recapBody = (await recapRes.json()) as {
    hang: { id: number; recapPhotoUrl: string | null; recapNote: string | null; status: string };
    updatedContacts: Array<{ contactId: number; newHours: number }>;
  };

  // 4a. Response payload reflects the persisted photo URL.
  assert.equal(recapBody.hang.recapPhotoUrl, photoUrl, "response.hang.recapPhotoUrl matches submitted url");
  assert.equal(recapBody.hang.recapNote, "Great catch-up over coffee.");
  assert.equal(recapBody.hang.status, "completed");
  assert.equal(recapBody.updatedContacts.length, 1);
  assert.equal(recapBody.updatedContacts[0].contactId, contactId);

  // 4b. Database row has the photo URL too — guards the regression even if
  //     the API ever stops echoing the field back.
  const [persistedHang] = await db.select().from(hangs).where(eq(hangs.id, hangId));
  assert.ok(persistedHang, "hang row should exist");
  assert.equal(persistedHang.recapPhotoUrl, photoUrl, "DB row recap_photo_url matches submitted url");
  assert.equal(persistedHang.status, "completed");
  assert.ok(persistedHang.recappedAt, "recappedAt should be set");
});

test("POST /hangs/:id/recap ignores the legacy mobile field name (photoUrl)", async () => {
  // The bug we just fixed was a silent rename: the mobile app sent `photoUrl`
  // and the server only read `recapPhotoUrl`. This test guards the contract by
  // submitting a recap that ONLY uses the legacy field and asserts no photo
  // gets persisted — a future drift in either direction will trip this.
  const contactRes = await fetch(`${baseUrl}/api/contacts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name: "Legacy Field Buddy", tier: "inner_5" }),
  });
  const legacyContact = (await contactRes.json()) as { id: number };

  const hangRes = await fetch(`${baseUrl}/api/hangs`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      contactIds: [legacyContact.id],
      placeName: "Legacy Diner",
      durationMinutes: 60,
    }),
  });
  const legacyHang = (await hangRes.json()) as { id: number };

  try {
    const recapRes = await fetch(`${baseUrl}/api/hangs/${legacyHang.id}/recap`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      // Intentionally use the WRONG field name to simulate the old bug.
      body: JSON.stringify({
        durationMinutes: 60,
        photoUrl: "https://example.test/photos/should-not-persist.jpg",
      }),
    });
    assert.equal(recapRes.status, 200);

    const [row] = await db.select().from(hangs).where(eq(hangs.id, legacyHang.id));
    assert.equal(
      row.recapPhotoUrl,
      null,
      "legacy `photoUrl` field must NOT be silently accepted — confirms the contract is still `recapPhotoUrl`",
    );
  } finally {
    await db.delete(hangLogs).where(eq(hangLogs.contactId, legacyContact.id));
    await db.delete(invitations).where(eq(invitations.hangId, legacyHang.id));
    await db.delete(hangs).where(eq(hangs.id, legacyHang.id));
    await db.delete(contacts).where(eq(contacts.id, legacyContact.id));
  }
});
