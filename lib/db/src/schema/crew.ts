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
  // Grow track — for users building a local circle from scratch
  growEnabled: boolean("grow_enabled").default(false).notNull(),
  growCity: text("grow_city"),
  growInterests: text("grow_interests").array(),
  growOnboardedAt: timestamp("grow_onboarded_at", { withTimezone: true }),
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

// ── Grow Track ─────────────────────────────────────────────────────────────
export const prospectSourceEnum = pgEnum("prospect_source", [
  "bridge",
  "regulars",
  "audience",
  "manual",
]);

export const prospectStatusEnum = pgEnum("prospect_status", [
  "audience",
  "prospect",
  "first_hang_scheduled",
  "promoted",
  "passed",
]);

export const audienceKindEnum = pgEnum("audience_kind", [
  "newsletter",
  "radio",
  "podcast",
  "other",
]);

export const bridgeStatusEnum = pgEnum("bridge_status", [
  "drafted",
  "sent",
  "replied",
  "no_reply",
  "closed",
]);

// Prospects — people on the path from stranger to friend
export const prospects = pgTable("prospects", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id)
    .notNull(),
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"),
  city: text("city"),
  notes: text("notes"),
  source: prospectSourceEnum("source").default("manual").notNull(),
  // Optional source attribution
  bridgeContactId: integer("bridge_contact_id").references(() => contacts.id),
  bridgeRequestId: integer("bridge_request_id"),
  regularsPracticeId: integer("regulars_practice_id"),
  audienceContactId: integer("audience_contact_id"),
  status: prospectStatusEnum("status").default("prospect").notNull(),
  promotedToContactId: integer("promoted_to_contact_id").references(
    () => contacts.id,
  ),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertProspectSchema = createInsertSchema(prospects).omit({
  id: true,
  createdAt: true,
  promotedToContactId: true,
});
export type Prospect = typeof prospects.$inferSelect;
export type InsertProspect = z.infer<typeof insertProspectSchema>;

// Bridge requests — "who do you know in {city}?" intros
export const bridgeRequests = pgTable("bridge_requests", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id)
    .notNull(),
  contactId: integer("contact_id")
    .references(() => contacts.id)
    .notNull(),
  city: text("city").notNull(),
  messageText: text("message_text"),
  status: bridgeStatusEnum("status").default("drafted").notNull(),
  replyText: text("reply_text"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  repliedAt: timestamp("replied_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertBridgeRequestSchema = createInsertSchema(bridgeRequests).omit({
  id: true,
  createdAt: true,
  sentAt: true,
  repliedAt: true,
  replyText: true,
});
export type BridgeRequest = typeof bridgeRequests.$inferSelect;
export type InsertBridgeRequest = z.infer<typeof insertBridgeRequestSchema>;

// Regulars practices — recurring venue+time exposure
export const regularsPractices = pgTable("regulars_practices", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id)
    .notNull(),
  venueName: text("venue_name").notNull(),
  venueAddress: text("venue_address"),
  // Day of week 0 (Sun) through 6 (Sat)
  dayOfWeek: integer("day_of_week").notNull(),
  // 24h "HH:MM"
  timeOfDay: text("time_of_day").notNull(),
  notes: text("notes"),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertRegularsPracticeSchema = createInsertSchema(regularsPractices).omit({
  id: true,
  createdAt: true,
});
export type RegularsPractice = typeof regularsPractices.$inferSelect;
export type InsertRegularsPractice = z.infer<typeof insertRegularsPracticeSchema>;

// Regulars check-ins — one per session attended
export const regularsCheckins = pgTable("regulars_checkins", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id)
    .notNull(),
  practiceId: integer("practice_id")
    .references(() => regularsPractices.id)
    .notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  // Free-text array of names recognized at this session
  namesRecognized: text("names_recognized").array(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertRegularsCheckinSchema = createInsertSchema(regularsCheckins).omit({
  id: true,
  createdAt: true,
});
export type RegularsCheckin = typeof regularsCheckins.$inferSelect;
export type InsertRegularsCheckin = z.infer<typeof insertRegularsCheckinSchema>;

// Audience contacts — newsletter / radio listener correspondence
export const audienceContacts = pgTable("audience_contacts", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id)
    .notNull(),
  kind: audienceKindEnum("kind").default("newsletter").notNull(),
  name: text("name"),
  email: text("email"),
  city: text("city"),
  note: text("note"),
  // When the audience member last interacted with the user (replied, etc.)
  lastInteractionAt: timestamp("last_interaction_at", { withTimezone: true }),
  promotedToProspectId: integer("promoted_to_prospect_id"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertAudienceContactSchema = createInsertSchema(audienceContacts).omit({
  id: true,
  createdAt: true,
  promotedToProspectId: true,
});
export type AudienceContact = typeof audienceContacts.$inferSelect;
export type InsertAudienceContact = z.infer<typeof insertAudienceContactSchema>;
