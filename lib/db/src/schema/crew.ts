import {
  pgTable,
  serial,
  text,
  timestamp,
  integer,
  real,
  boolean,
  pgEnum,
  date,
  jsonb,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

// ── Enums ──────────────────────────────────────────────────────────────────
export const tierEnum = pgEnum("tier", [
  "inner_5",
  "sympathy_15",
  "affinity_50",
  "unranked",
]);

export const localityEnum = pgEnum("locality", ["local", "diaspora"]);

export const preferredChannelEnum = pgEnum("preferred_channel", [
  "sms",
  "email",
  "phone",
  "copy",
]);

export const vibeEnum = pgEnum("vibe", [
  "chill",
  "activity",
  "catch_up",
  "celebration",
]);

export const hangStatusEnum = pgEnum("hang_status", [
  "draft",
  "sent",
  "confirmed",
  "completed",
  "cancelled",
]);

export const placeKindEnum = pgEnum("place_kind", [
  "suggested",
  "searched",
  "home",
  "custom",
]);

export const invitationStatusEnum = pgEnum("invitation_status", [
  "drafted",
  "sent",
  "yes",
  "no",
  "maybe",
  "proposed_other",
]);

// ── Users ──────────────────────────────────────────────────────────────────
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  phone: text("phone"),
  address: text("address"),
  voiceMemoConsent: boolean("voice_memo_consent").default(false),
  passwordSalt: text("password_salt"),
  passwordHash: text("password_hash"),
  proSubscriptionActive: boolean("pro_subscription_active").default(false).notNull(),
  proSubscriptionExpiresAt: timestamp("pro_subscription_expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertUserSchema = createInsertSchema(users).omit({
  id: true,
  createdAt: true,
});
export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;

// ── Contacts ───────────────────────────────────────────────────────────────
export const contacts = pgTable("contacts", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id)
    .notNull(),
  name: text("name").notNull(),
  photoUrl: text("photo_url"),
  phone: text("phone"),
  email: text("email"),
  preferredChannel: preferredChannelEnum("preferred_channel").default("sms"),
  socialHandles: jsonb("social_handles").$type<{
    instagram?: string;
    linkedin?: string;
    twitter?: string;
  }>(),
  tier: tierEnum("tier").default("unranked").notNull(),
  locality: localityEnum("locality").default("local").notNull(),
  city: text("city"),
  address: text("address"),
  howWeMet: text("how_we_met"),
  familyNotes: text("family_notes"),
  obsessions: text("obsessions").array(),
  notes: text("notes"),
  birthday: date("birthday"),
  totalHallHours: real("total_hall_hours").default(0).notNull(),
  lastHangAt: timestamp("last_hang_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertContactSchema = createInsertSchema(contacts).omit({
  id: true,
  createdAt: true,
  totalHallHours: true,
  lastHangAt: true,
});
export type Contact = typeof contacts.$inferSelect;
export type InsertContact = z.infer<typeof insertContactSchema>;

// ── Hangs ──────────────────────────────────────────────────────────────────
export const hangs = pgTable("hangs", {
  id: serial("id").primaryKey(),
  hostUserId: integer("host_user_id")
    .references(() => users.id)
    .notNull(),
  placeName: text("place_name"),
  placeAddress: text("place_address"),
  placeId: text("place_id"),
  placeKind: placeKindEnum("place_kind").default("custom"),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  durationMinutes: integer("duration_minutes").default(90),
  vibe: vibeEnum("vibe").default("chill"),
  status: hangStatusEnum("status").default("draft").notNull(),
  recapPhotoUrl: text("recap_photo_url"),
  recapNote: text("recap_note"),
  recapVoiceMemoUrl: text("recap_voice_memo_url"),
  recappedAt: timestamp("recapped_at", { withTimezone: true }),
  gcalEventId: text("gcal_event_id"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertHangSchema = createInsertSchema(hangs).omit({
  id: true,
  createdAt: true,
  recapPhotoUrl: true,
  recapNote: true,
  recapVoiceMemoUrl: true,
  recappedAt: true,
});
export type Hang = typeof hangs.$inferSelect;
export type InsertHang = z.infer<typeof insertHangSchema>;

// ── Invitations ────────────────────────────────────────────────────────────
export const invitations = pgTable("invitations", {
  id: serial("id").primaryKey(),
  hangId: integer("hang_id")
    .references(() => hangs.id)
    .notNull(),
  contactId: integer("contact_id")
    .references(() => contacts.id)
    .notNull(),
  messageText: text("message_text"),
  channel: preferredChannelEnum("channel").default("sms"),
  rsvpToken: text("rsvp_token").notNull().unique(),
  status: invitationStatusEnum("status").default("drafted").notNull(),
  proposedAlternate: text("proposed_alternate"),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertInvitationSchema = createInsertSchema(invitations).omit({
  id: true,
  createdAt: true,
  proposedAlternate: true,
  respondedAt: true,
});
export type Invitation = typeof invitations.$inferSelect;
export type InsertInvitation = z.infer<typeof insertInvitationSchema>;

// ── HangLogs ───────────────────────────────────────────────────────────────
export const hangLogs = pgTable("hang_logs", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id")
    .references(() => contacts.id)
    .notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  durationMinutes: integer("duration_minutes").default(60).notNull(),
  placeName: text("place_name"),
  activityDescription: text("activity_description"),
  wasInPerson: boolean("was_in_person").default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertHangLogSchema = createInsertSchema(hangLogs).omit({
  id: true,
  createdAt: true,
});
export type HangLog = typeof hangLogs.$inferSelect;
export type InsertHangLog = z.infer<typeof insertHangLogSchema>;
