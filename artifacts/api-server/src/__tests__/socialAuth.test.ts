import { test, after } from "node:test";
import assert from "node:assert/strict";

import { db } from "@workspace/db";
import { users } from "@workspace/db/schema";
import { and, eq, inArray } from "drizzle-orm";

import { findOrCreateSocialUser } from "../routes/auth";

const createdIds: number[] = [];
const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

after(async () => {
  if (createdIds.length > 0) {
    await db.delete(users).where(inArray(users.id, createdIds));
  }
});

test("Apple first sign-in creates a row from email + sub", async () => {
  const subject = `apple-sub-${tag}`;
  const email = `apple-${tag}@example.test`;
  const user = await findOrCreateSocialUser("apple", {
    subject,
    email,
    name: "Apple Tester",
  });
  assert.ok(user.id, "user id present");
  assert.equal(user.email, email);
  assert.equal(user.authProvider, "apple");
  assert.equal(user.authSubject, subject);
  createdIds.push(user.id);
});

test("Apple returning sign-in resolves by sub even when email is missing", async () => {
  const subject = `apple-sub-return-${tag}`;
  const email = `apple-return-${tag}@example.test`;
  const first = await findOrCreateSocialUser("apple", {
    subject,
    email,
    name: "Returning Tester",
  });
  createdIds.push(first.id);

  // Second call with the same sub but no email/name — Apple's typical
  // post-first-authorization behavior. Must succeed and return the same row.
  const second = await findOrCreateSocialUser("apple", {
    subject,
    email: null,
    name: null,
  });
  assert.equal(second.id, first.id, "same user returned by subject");
  assert.equal(second.email, email, "stored email preserved");
});

test("Apple first sign-in without email surfaces apple_no_email", async () => {
  const subject = `apple-sub-noemail-${tag}`;
  await assert.rejects(
    () =>
      findOrCreateSocialUser("apple", {
        subject,
        email: null,
        name: null,
      }),
    (err: Error & { code?: string }) => err.code === "apple_no_email",
  );

  // And no row was created as a side-effect.
  const rows = await db
    .select()
    .from(users)
    .where(and(eq(users.authProvider, "apple"), eq(users.authSubject, subject)));
  assert.equal(rows.length, 0);
});
