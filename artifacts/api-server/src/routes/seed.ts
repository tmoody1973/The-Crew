import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { users, contacts } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const router: IRouter = Router();

router.post("/seed/demo", async (_req, res) => {
  const existing = await db.select().from(users).where(eq(users.email, "tarik@thecrew.app"));
  let userId: number;

  if (existing.length > 0) {
    userId = existing[0].id;
  } else {
    const [user] = await db
      .insert(users)
      .values({ email: "tarik@thecrew.app", name: "Tarik Moody", phone: "+14145550001" })
      .returning();
    userId = user.id;
  }

  const existingContacts = await db.select().from(contacts).where(eq(contacts.userId, userId));
  if (existingContacts.length > 0) {
    res.json({ message: "Already seeded", userId, contactCount: existingContacts.length });
    return;
  }

  const now = Date.now();
  const daysAgo = (d: number) => new Date(now - d * 24 * 60 * 60 * 1000);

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
      totalHallHours: 143,
      lastHangAt: daysAgo(87),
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
      totalHallHours: 68,
      lastHangAt: daysAgo(41),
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
      totalHallHours: 112,
      lastHangAt: daysAgo(124),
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
      totalHallHours: 34,
      lastHangAt: daysAgo(19),
    },
  ];

  const inserted = await db.insert(contacts).values(demoContacts).returning();
  res.json({ message: "Demo seeded", userId, contacts: inserted.map((c) => c.name) });
});

export default router;
