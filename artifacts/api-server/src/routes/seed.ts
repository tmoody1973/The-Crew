import { Router, type IRouter } from "express";
import crypto from "crypto";
import { db } from "@workspace/db";
import { users, contacts, hangs, invitations, hangLogs } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { hashPassword } from "../lib/auth";

const router: IRouter = Router();

const DEFAULT_PASSWORD = "milwaukee2026";

// Stable Unsplash photo (jazz club / dim warm lighting) — used for the one
// recap that has a photo attached, so the demo shows a non-empty media slot.
const DEMO_RECAP_PHOTO_URL =
  "https://images.unsplash.com/photo-1485579149621-3123dd979885?w=1200&q=80";

const generateToken = () => crypto.randomBytes(24).toString("base64url");

router.post("/seed/demo", async (_req, res) => {
  // Gate the demo seed endpoint so it cannot be hit on a production
  // deployment unless the operator explicitly opts in. The endpoint returns
  // working credentials and would otherwise be a credential-leak surface.
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_DEMO_SEED !== "true") {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const existing = await db.select().from(users).where(eq(users.email, "tarik@thecrew.app"));
  let userId: number;

  if (existing.length > 0) {
    userId = existing[0].id;
    // Backfill password if not set yet
    if (!existing[0].passwordHash) {
      const { salt, hash } = hashPassword(DEFAULT_PASSWORD);
      await db.update(users).set({ passwordSalt: salt, passwordHash: hash }).where(eq(users.id, userId));
    }
  } else {
    const { salt, hash } = hashPassword(DEFAULT_PASSWORD);
    const [user] = await db
      .insert(users)
      .values({
        email: "tarik@thecrew.app",
        name: "Tarik Moody",
        phone: "+14145550001",
        passwordSalt: salt,
        passwordHash: hash,
      })
      .returning();
    userId = user.id;
  }

  const existingContacts = await db.select().from(contacts).where(eq(contacts.userId, userId));
  if (existingContacts.length > 0) {
    // Re-running on an already-seeded account is a no-op — the original
    // contact insert is the idempotency anchor, so recap rows seeded in the
    // same call are also skipped here. Report counts so callers can sanity
    // check the existing state.
    const existingHangs = await db.select().from(hangs).where(eq(hangs.hostUserId, userId));
    res.json({
      message: "Already seeded",
      userId,
      contactCount: existingContacts.length,
      recapCount: existingHangs.filter((h) => h.status === "completed").length,
      loginEmail: "tarik@thecrew.app",
      loginPassword: DEFAULT_PASSWORD,
    });
    return;
  }

  const now = Date.now();
  const daysAgo = (d: number) => new Date(now - d * 24 * 60 * 60 * 1000);

  // Contacts are inserted with totalHallHours/lastHangAt left at the schema
  // defaults; both are recomputed from the seeded recaps below so the demo
  // numbers always reconcile with the hang history a reviewer can click into.
  const demoContacts = [
    {
      userId,
      name: "Marcus Webb",
      phone: "+14145550101",
      tier: "inner_5" as const,
      locality: "local" as const,
      city: "Milwaukee",
      familyNotes: "Sons Theo (12) and Sam (9). Theo plays basketball, Sam is into Legos.",
      obsessions: ["jazz", "bbq", "parenting"],
      notes: "My oldest Milwaukee friend. We've known each other since 2008.",
      howWeMet: "At a community meeting for the 30th Street Corridor plan.",
    },
    {
      userId,
      name: "Dre Washington",
      phone: "+14145550102",
      tier: "sympathy_15" as const,
      locality: "local" as const,
      city: "Milwaukee",
      familyNotes: null,
      obsessions: ["jazz", "vinyl", "Coltrane"],
      notes: "We always end up at the same shows without planning it.",
      howWeMet: "At a Lakefront Brewery jazz night.",
    },
    {
      userId,
      name: "Carlos Medina",
      phone: "+14415550103",
      tier: "inner_5" as const,
      locality: "diaspora" as const,
      city: "Chicago",
      familyNotes: "Daughter Lucia (7). His wife Ana is a doctor.",
      obsessions: ["architecture", "modernism", "sake", "civic tech"],
      notes: "One of the sharpest thinkers I know. We can talk for hours.",
      howWeMet: "Through a mutual friend at a civic tech conference in 2015.",
    },
    {
      userId,
      name: "Jamal Brooks",
      phone: "+14145550104",
      tier: "sympathy_15" as const,
      locality: "local" as const,
      city: "Milwaukee",
      familyNotes: null,
      obsessions: ["civic tech", "Black Milwaukee", "policy"],
      notes: "Runs a neighborhood association. Always knows what's happening politically.",
      howWeMet: "At a 30th Street Corridor community meeting.",
    },
  ];

  // 8 past hangs spread over ~6 months. Each row is `completed` with recap
  // fields set; one carries a stable demo photo URL so the recap surfaces
  // show a non-empty media slot. Attendees reference contacts by name so the
  // fixture stays readable even as ids shift between dev DB resets.
  const recapFixtures: Array<{
    daysAgo: number;
    durationMinutes: number;
    activityType:
      | "show"
      | "walk"
      | "meal"
      | "hobby"
      | "errand"
      | "game"
      | "work_side_by_side"
      | "build"
      | "talk";
    activityTitle: string;
    vibe: "chill" | "activity" | "catch_up" | "celebration";
    placeName: string;
    placeAddress: string | null;
    recapNote: string;
    recapPhotoUrl: string | null;
    attendees: string[];
  }> = [
    {
      daysAgo: 19,
      durationMinutes: 60,
      activityType: "walk",
      activityTitle: "Coffee + neighborhood walk",
      vibe: "catch_up",
      placeName: "Anodyne Coffee — Walker's Point",
      placeAddress: "224 W Bruce St, Milwaukee, WI",
      recapNote:
        "Walked the block after coffee. Jamal's been pulling long nights on the corridor plan — sounds like the alderman finally returned his calls.",
      recapPhotoUrl: null,
      attendees: ["Jamal Brooks"],
    },
    {
      daysAgo: 41,
      durationMinutes: 90,
      activityType: "show",
      activityTitle: "Lakefront jazz night",
      vibe: "chill",
      placeName: "Lakefront Brewery",
      placeAddress: "1872 N Commerce St, Milwaukee, WI",
      recapNote:
        "Caught the late set at Lakefront — Dre brought the new Coltrane reissue and made me listen to side B in the parking lot before I could leave.",
      recapPhotoUrl: DEMO_RECAP_PHOTO_URL,
      attendees: ["Dre Washington"],
    },
    {
      daysAgo: 52,
      durationMinutes: 75,
      activityType: "work_side_by_side",
      activityTitle: "30th Street Corridor working session",
      vibe: "activity",
      placeName: "Sherman Phoenix",
      placeAddress: "3536 W Fond du Lac Ave, Milwaukee, WI",
      recapNote:
        "Co-worked for an hour. Jamal walked me through the new community-input deck — feedback: cut the third slide, lead with the survey numbers.",
      recapPhotoUrl: null,
      attendees: ["Jamal Brooks"],
    },
    {
      daysAgo: 87,
      durationMinutes: 120,
      activityType: "show",
      activityTitle: "Late set at The Estate",
      vibe: "chill",
      placeName: "The Estate",
      placeAddress: "2423 N Murray Ave, Milwaukee, WI",
      recapNote:
        "Caught the 11pm trio with Marcus. Theo's basketball schedule has him stretched thin — first night he's been out in weeks.",
      recapPhotoUrl: null,
      attendees: ["Marcus Webb"],
    },
    {
      daysAgo: 95,
      durationMinutes: 150,
      activityType: "hobby",
      activityTitle: "Vinyl listening session",
      vibe: "chill",
      placeName: "Dre's place",
      placeAddress: null,
      recapNote:
        "Vinyl session at Dre's. Played the whole Live at Birdland record start to finish, then argued for an hour about whether McCoy Tyner gets enough credit.",
      recapPhotoUrl: null,
      attendees: ["Dre Washington"],
    },
    {
      daysAgo: 124,
      durationMinutes: 120,
      activityType: "walk",
      activityTitle: "Architecture walk through the Loop",
      vibe: "activity",
      placeName: "Chicago Loop",
      placeAddress: "Chicago, IL",
      recapNote:
        "Two hours wandering the Loop with Carlos pointing at every Mies building. Lucia is starting second grade — Ana picked her school.",
      recapPhotoUrl: null,
      attendees: ["Carlos Medina"],
    },
    {
      daysAgo: 145,
      durationMinutes: 180,
      activityType: "meal",
      activityTitle: "Backyard BBQ + sake tasting",
      vibe: "celebration",
      placeName: "Tarik's backyard",
      placeAddress: null,
      recapNote:
        "BBQ with Marcus and Carlos. Carlos brought three sakes from a Chicago shop, Marcus brought ribs. Carlos drove back the same night — we should make it a sleepover next time.",
      recapPhotoUrl: null,
      attendees: ["Marcus Webb", "Carlos Medina"],
    },
    {
      daysAgo: 168,
      durationMinutes: 90,
      activityType: "game",
      activityTitle: "Bucks pre-season + the boys",
      vibe: "activity",
      placeName: "Fiserv Forum",
      placeAddress: "1111 N Phillips Ave, Milwaukee, WI",
      recapNote:
        "Took Theo and Sam to the Bucks pre-season with Marcus. Theo wants to talk hoops every time we see each other now.",
      recapPhotoUrl: null,
      attendees: ["Marcus Webb"],
    },
  ];

  // Wrap the contact + recap fan-out in a single transaction so a mid-seed
  // failure (e.g. a bad fixture row) doesn't leave the demo account with
  // contacts but no recaps — which the "Already seeded" short-circuit would
  // then silently lock in on subsequent reruns.
  const insertedContacts = await db.transaction(async (tx) => {
    const seededContacts = await tx.insert(contacts).values(demoContacts).returning();
    const byName = new Map(seededContacts.map((c) => [c.name, c]));

    // Per-contact aggregates derived as we insert. Replaces the previously
    // hard-coded totalHallHours / lastHangAt values on each contact so the
    // numbers always match the visible recap history.
    const aggregates = new Map<number, { totalHours: number; lastHangAt: Date }>();

    for (const fixture of recapFixtures) {
      const scheduledAt = daysAgo(fixture.daysAgo);
      const [hang] = await tx
        .insert(hangs)
        .values({
          hostUserId: userId,
          placeName: fixture.placeName,
          placeAddress: fixture.placeAddress,
          placeKind: "custom",
          scheduledAt,
          durationMinutes: fixture.durationMinutes,
          vibe: fixture.vibe,
          activityType: fixture.activityType,
          activityTitle: fixture.activityTitle,
          status: "completed",
          recapNote: fixture.recapNote,
          recapPhotoUrl: fixture.recapPhotoUrl,
          recappedAt: scheduledAt,
        })
        .returning();

      for (const attendeeName of fixture.attendees) {
        const contact = byName.get(attendeeName);
        if (!contact) continue;

        await tx.insert(invitations).values({
          hangId: hang.id,
          contactId: contact.id,
          channel: "sms",
          rsvpToken: generateToken(),
          status: "yes",
          respondedAt: scheduledAt,
        });

        await tx.insert(hangLogs).values({
          contactId: contact.id,
          occurredAt: scheduledAt,
          durationMinutes: fixture.durationMinutes,
          placeName: fixture.placeName,
          activityDescription: fixture.recapNote,
          wasInPerson: true,
        });

        const prev = aggregates.get(contact.id);
        const hoursToAdd = fixture.durationMinutes / 60;
        if (!prev) {
          aggregates.set(contact.id, { totalHours: hoursToAdd, lastHangAt: scheduledAt });
        } else {
          aggregates.set(contact.id, {
            totalHours: prev.totalHours + hoursToAdd,
            lastHangAt: scheduledAt > prev.lastHangAt ? scheduledAt : prev.lastHangAt,
          });
        }
      }
    }

    for (const [contactId, agg] of aggregates) {
      await tx
        .update(contacts)
        .set({ totalHallHours: agg.totalHours, lastHangAt: agg.lastHangAt })
        .where(eq(contacts.id, contactId));
    }

    return seededContacts;
  });

  res.json({
    message: "Demo seeded",
    userId,
    contacts: insertedContacts.map((c) => c.name),
    recapCount: recapFixtures.length,
    loginEmail: "tarik@thecrew.app",
    loginPassword: DEFAULT_PASSWORD,
  });
});

export default router;
