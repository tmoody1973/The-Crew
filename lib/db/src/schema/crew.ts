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

// Activity-anchored hangs: shoulder-to-shoulder framings male friendship
// tends to find easier than face-to-face "let's catch up". `talk` exists so
// the legacy "just talk" path still has an explicit choice.
export const activityTypeEnum = pgEnum("activity_type", [
  "show",
  "walk",
  "meal",
  "hobby",
  "errand",
  "game",
  "work_side_by_side",
  "build",
  "talk",
]);

export const cancelledByEnum = pgEnum("cancelled_by", ["host", "attendee"]);

export const crewCadenceEnum = pgEnum("crew_cadence", [
  "weekly",
  "biweekly",
  "monthly",
  "ad_hoc",
]);

export const crewHostPolicyEnum = pgEnum("crew_host_policy", [
  "rotating",
  "fixed",
  "none",
]);

export const crewSessionStatusEnum = pgEnum("crew_session_status", [
  "suggested",
  "scheduled",
  "completed",
  "skipped",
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
  // Authentication provider: "email" (password-based), "google", or "apple".
  // Defaults to "email" so legacy rows behave unchanged.
  authProvider: text("auth_provider").default("email").notNull(),
  // Provider-issued stable subject identifier (Google `sub`, Apple `sub`).
  // Null for email/password accounts. Combined with authProvider this is
  // what we use to look up returning social users.
  authSubject: text("auth_subject"),
  proSubscriptionActive: boolean("pro_subscription_active").default(false).notNull(),
  proSubscriptionExpiresAt: timestamp("pro_subscription_expires_at", { withTimezone: true }),
  // Grow track — for users building a local circle from scratch
  growEnabled: boolean("grow_enabled").default(false).notNull(),
  growCity: text("grow_city"),
  growInterests: text("grow_interests").array(),
  growOnboardedAt: timestamp("grow_onboarded_at", { withTimezone: true }),
  // Loneliness baseline (UCLA-3) — quarterly self-measurement. We store
  // user preferences for the prompt here so the home view can decide whether
  // to surface the quiet check-in card without an extra round trip.
  // `lonelinessPromptDisabled`: user has opted out of quarterly prompting
  // entirely (they can still take a check-in on demand).
  // `lonelinessSnoozedUntil`: a soft "not now" — suppress the home card until
  // this date. Cleared automatically once a check-in is recorded.
  lonelinessPromptDisabled: boolean("loneliness_prompt_disabled")
    .default(false)
    .notNull(),
  lonelinessSnoozedUntil: timestamp("loneliness_snoozed_until", {
    withTimezone: true,
  }),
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

// ── Password reset tokens ──────────────────────────────────────────────────
// Single-use, short-lived tokens for the forgot-password flow.
// We persist only the SHA-256 hash of the raw token so a leaked DB read
// can't be used to hijack pending resets. `usedAt` enforces single use;
// `expiresAt` is checked at lookup time. The optional `requestIp` is
// recorded for rate-limiting / abuse review.
export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id)
    .notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  requestIp: text("request_ip"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;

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
  region: text("region"),
  country: text("country"),
  timezone: text("timezone"),
  latitude: real("latitude"),
  longitude: real("longitude"),
  address: text("address"),
  howWeMet: text("how_we_met"),
  familyNotes: text("family_notes"),
  obsessions: text("obsessions").array(),
  notes: text("notes"),
  birthday: date("birthday"),
  totalHallHours: real("total_hall_hours").default(0).notNull(),
  asyncHallHours: real("async_hall_hours").default(0).notNull(),
  lastHangAt: timestamp("last_hang_at", { withTimezone: true }),
  lastTouchAt: timestamp("last_touch_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertContactSchema = createInsertSchema(contacts).omit({
  id: true,
  createdAt: true,
  totalHallHours: true,
  asyncHallHours: true,
  lastHangAt: true,
  lastTouchAt: true,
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
  // Activity-anchored hang fields. `activityType` defaults to talk so older
  // rows behave identically; new wizard flow always sets it explicitly.
  activityType: activityTypeEnum("activity_type").default("talk"),
  activityTitle: text("activity_title"),
  status: hangStatusEnum("status").default("draft").notNull(),
  // Soft-cancel + recover lifecycle. A cancelled hang is not deleted; the
  // user can act on it from the Recover screen until they explicitly dismiss
  // (clearing needsRebook) or schedule a follow-up.
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  cancelledBy: cancelledByEnum("cancelled_by"),
  cancelReason: text("cancel_reason"),
  needsRebook: boolean("needs_rebook").default(false).notNull(),
  // When the user picks "snooze for N weeks" from Recover we stash the
  // ready-to-rebook date here. The contact-card badge stays muted until then.
  rebookSnoozedUntil: timestamp("rebook_snoozed_until", { withTimezone: true }),
  // Set when a Recover→Reschedule creates a new hang inheriting activity +
  // attendees from this one. Lets us hide the badge once the loop is closed.
  rebookHangId: integer("rebook_hang_id"),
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

// ── Standing Crews ─────────────────────────────────────────────────────────
// A standing crew is a persistent small group (poker night, Tuesday run, etc.)
// with a cadence and optional default activity/venue. Sessions are planned
// objects that link to a hang once the host schedules one.

export const crewStandings = pgTable("crew_standings", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id)
    .notNull(),
  name: text("name").notNull(),
  cadence: crewCadenceEnum("cadence").default("monthly").notNull(),
  defaultActivityType: activityTypeEnum("default_activity_type"),
  defaultActivityTitle: text("default_activity_title"),
  defaultVenueName: text("default_venue_name"),
  defaultVenueAddress: text("default_venue_address"),
  defaultPlaceId: text("default_place_id"),
  hostPolicy: crewHostPolicyEnum("host_policy").default("rotating").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertCrewStandingSchema = createInsertSchema(crewStandings).omit({
  id: true,
  createdAt: true,
});
export type CrewStanding = typeof crewStandings.$inferSelect;
export type InsertCrewStanding = z.infer<typeof insertCrewStandingSchema>;

export const crewMembers = pgTable("crew_members", {
  id: serial("id").primaryKey(),
  crewId: integer("crew_id")
    .references(() => crewStandings.id)
    .notNull(),
  contactId: integer("contact_id")
    .references(() => contacts.id)
    .notNull(),
  // isHostEligible: host rotation only considers members with this set true
  isHostEligible: boolean("is_host_eligible").default(true).notNull(),
  // hostOrder: lower number = next in rotation; incremented after each hosting turn
  hostOrder: integer("host_order").default(0).notNull(),
  // pausedAt: quiet exit — member hidden from planning without a notification storm
  pausedAt: timestamp("paused_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertCrewMemberSchema = createInsertSchema(crewMembers).omit({
  id: true,
  createdAt: true,
  pausedAt: true,
});
export type CrewMember = typeof crewMembers.$inferSelect;
export type InsertCrewMember = z.infer<typeof insertCrewMemberSchema>;

export const crewSessions = pgTable("crew_sessions", {
  id: serial("id").primaryKey(),
  crewId: integer("crew_id")
    .references(() => crewStandings.id)
    .notNull(),
  // hangId: set once the host schedules the session via the hang wizard
  hangId: integer("hang_id").references(() => hangs.id),
  // hostContactId: the member who is hosting this session (nullable for no-host crews)
  hostContactId: integer("host_contact_id").references(() => contacts.id),
  // scheduledFor: suggested or confirmed date for this session
  scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
  status: crewSessionStatusEnum("status").default("suggested").notNull(),
  // note: recap note for the whole session (group context)
  note: text("note"),
  // attendeeContactIds: JSON array of contact IDs who actually showed up
  attendeeContactIds: jsonb("attendee_contact_ids").$type<number[]>(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertCrewSessionSchema = createInsertSchema(crewSessions).omit({
  id: true,
  createdAt: true,
});
export type CrewSession = typeof crewSessions.$inferSelect;
export type InsertCrewSession = z.infer<typeof insertCrewSessionSchema>;

// ── Crew Messages ──────────────────────────────────────────────────────────
// One shared thread per standing crew. The signed-in user posts; messages
// can optionally be attributed to a member contact (e.g. relaying what a
// crew member texted from outside the app: "Bob said: running late").
// `crewThreadReads` records the per-user lastReadAt so we can show an
// unread badge on the crew chip without re-counting on every render.
export const crewMessages = pgTable("crew_messages", {
  id: serial("id").primaryKey(),
  crewId: integer("crew_id")
    .references(() => crewStandings.id)
    .notNull(),
  // Author user — currently always the signed-in owner. Kept explicit so
  // multi-user crews are a non-breaking schema migration later.
  userId: integer("user_id")
    .references(() => users.id)
    .notNull(),
  // Optional contact attribution: null means "from me", otherwise the
  // message is shown as if posted by that crew member.
  authorContactId: integer("author_contact_id").references(() => contacts.id),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertCrewMessageSchema = createInsertSchema(crewMessages).omit({
  id: true,
  createdAt: true,
});
export type CrewMessage = typeof crewMessages.$inferSelect;
export type InsertCrewMessage = z.infer<typeof insertCrewMessageSchema>;

export const crewThreadReads = pgTable("crew_thread_reads", {
  id: serial("id").primaryKey(),
  crewId: integer("crew_id")
    .references(() => crewStandings.id)
    .notNull(),
  userId: integer("user_id")
    .references(() => users.id)
    .notNull(),
  lastReadAt: timestamp("last_read_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export type CrewThreadRead = typeof crewThreadReads.$inferSelect;

// Per-message, per-member read receipts. Lets the UI show "seen by Alice,
// Bob" under each message. The poster (author user) is implicitly seen;
// when authorContactId is set, that contact is auto-marked seen on insert.
// Owner explicitly marks other members as seen as they reply via
// out-of-band channels ("Bob texted back, he's in").
export const crewMessageReads = pgTable("crew_message_reads", {
  id: serial("id").primaryKey(),
  messageId: integer("message_id")
    .references(() => crewMessages.id)
    .notNull(),
  contactId: integer("contact_id")
    .references(() => contacts.id)
    .notNull(),
  readAt: timestamp("read_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export type CrewMessageRead = typeof crewMessageReads.$inferSelect;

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

// ── Async Touches ──────────────────────────────────────────────────────────
// Long-distance friendships need a way to count async contact in the ledger.
// Each touch type has a documented weight relative to in-person time so that
// e.g. a 30-min phone call adds fewer Hall Hours than a 30-min coffee.
export const touchTypeEnum = pgEnum("touch_type", [
  "voice_memo",
  "phone_call",
  "video_call",
  "letter",
  "postcard",
]);

// Authoritative weights — keep in sync with mobile UI labels.
// In-person = 1.0 by definition (recorded via hangLogs / hangs.recap).
export const TOUCH_TYPE_WEIGHTS: Record<string, number> = {
  voice_memo: 0.4,
  phone_call: 0.5,
  video_call: 0.6,
  letter: 0.3,
  postcard: 0.15,
};

// Default duration in minutes when the user doesn't specify (letters/postcards
// don't really have a duration; we still want the ledger entry to count).
export const TOUCH_TYPE_DEFAULT_MINUTES: Record<string, number> = {
  voice_memo: 5,
  phone_call: 30,
  video_call: 30,
  letter: 30,
  postcard: 10,
};

export const touches = pgTable("touches", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id")
    .references(() => contacts.id)
    .notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  type: touchTypeEnum("type").notNull(),
  durationMinutes: integer("duration_minutes").default(30).notNull(),
  // Stored at insert time so historical entries don't shift if we ever tune
  // the weight table.
  weight: real("weight").notNull(),
  // Effective hours added = (durationMinutes / 60) * weight, persisted for
  // ledger display so we don't recompute on every render.
  hoursAdded: real("hours_added").notNull(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertTouchSchema = createInsertSchema(touches).omit({
  id: true,
  createdAt: true,
});
export type Touch = typeof touches.$inferSelect;
export type InsertTouch = z.infer<typeof insertTouchSchema>;

// ── Standing Async Rituals ─────────────────────────────────────────────────
export const ritualCadenceEnum = pgEnum("ritual_cadence", [
  "weekly",
  "biweekly",
  "monthly",
  "custom",
]);

export const asyncRituals = pgTable("async_rituals", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id)
    .notNull(),
  contactId: integer("contact_id")
    .references(() => contacts.id)
    .notNull(),
  type: touchTypeEnum("type").notNull(),
  cadence: ritualCadenceEnum("cadence").notNull(),
  // For weekly/biweekly cadences: 0 (Sun) - 6 (Sat). null for monthly/custom.
  dayOfWeek: integer("day_of_week"),
  // 24h "HH:MM" in the contact's timezone.
  timeOfDay: text("time_of_day"),
  // For "custom": days between expected touches.
  intervalDays: integer("interval_days"),
  active: boolean("active").default(true).notNull(),
  // The user-facing name. Populated server-side from type+cadence if not set.
  label: text("label"),
  // Computed at write time / on each touch.
  nextDueAt: timestamp("next_due_at", { withTimezone: true }),
  lastFulfilledAt: timestamp("last_fulfilled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertAsyncRitualSchema = createInsertSchema(asyncRituals).omit({
  id: true,
  createdAt: true,
  nextDueAt: true,
  lastFulfilledAt: true,
});
export type AsyncRitual = typeof asyncRituals.$inferSelect;
export type InsertAsyncRitual = z.infer<typeof insertAsyncRitualSchema>;

// ── Outbound Trips ─────────────────────────────────────────────────────────
// User declares "I'm going to LA May 12-16"; app surfaces contacts there.
export const trips = pgTable("trips", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id)
    .notNull(),
  destinationCity: text("destination_city").notNull(),
  destinationRegion: text("destination_region"),
  destinationCountry: text("destination_country"),
  destinationLatitude: real("destination_latitude"),
  destinationLongitude: real("destination_longitude"),
  // Match radius in miles for the candidate-finder. Default 50 keeps a rough
  // metro/region scope; users can widen for road trips or shrink for dense
  // city blocks.
  radiusMi: integer("radius_mi").default(50).notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertTripSchema = createInsertSchema(trips).omit({
  id: true,
  createdAt: true,
});
export type Trip = typeof trips.$inferSelect;
export type InsertTrip = z.infer<typeof insertTripSchema>;

// ── Inbound Visits ─────────────────────────────────────────────────────────
// User notes "Marcus is in town March 4-7"; that contact rises on the home view.
export const inboundVisits = pgTable("inbound_visits", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id)
    .notNull(),
  contactId: integer("contact_id")
    .references(() => contacts.id)
    .notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertInboundVisitSchema = createInsertSchema(inboundVisits).omit({
  id: true,
  createdAt: true,
});
export type InboundVisit = typeof inboundVisits.$inferSelect;
export type InsertInboundVisit = z.infer<typeof insertInboundVisitSchema>;

// ── Loneliness Baseline (UCLA-3) ───────────────────────────────────────────
// Validated three-item loneliness scale (Hughes et al., 2004), suggested as a
// quiet quarterly self-measurement so users can see whether the app is moving
// the only number that matters. Each item is scored 1 (hardly ever) → 3
// (often). The sum is 3-9; UCLA published bands group 3-5 = lower, 6-7 =
// moderate, 8-9 = higher loneliness.
//
// Notes on tone: this table intentionally has no "streak"-style fields. We
// store only the raw responses, the computed sum, and the timestamp. The
// home-view prompt cadence is derived from the most recent createdAt.
export const lonelinessCheckins = pgTable("loneliness_checkins", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id)
    .notNull(),
  // UCLA-3 items, each 1-3:
  //   q1: How often do you feel that you lack companionship?
  //   q2: How often do you feel left out?
  //   q3: How often do you feel isolated from others?
  q1Companionship: integer("q1_companionship").notNull(),
  q2LeftOut: integer("q2_left_out").notNull(),
  q3Isolated: integer("q3_isolated").notNull(),
  // Stored sum so chart queries don't recompute on every read.
  score: integer("score").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const insertLonelinessCheckinSchema = createInsertSchema(
  lonelinessCheckins,
).omit({
  id: true,
  createdAt: true,
  score: true,
});
export type LonelinessCheckin = typeof lonelinessCheckins.$inferSelect;
export type InsertLonelinessCheckin = z.infer<
  typeof insertLonelinessCheckinSchema
>;
