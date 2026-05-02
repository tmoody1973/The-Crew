import { db } from "@workspace/db";
import { hangs, type Hang } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { googleApiCall } from "./googleOauth";
import { logger } from "./logger";

export type PushResult =
  | { ok: true; eventId: string; eventUrl: string; updated: boolean }
  | { ok: false; reason: "not_connected" | "no_scheduled_at" | "not_found" | "api_error"; status?: number; detail?: string };

function buildEventBody(hang: Hang) {
  const start = new Date(hang.scheduledAt as Date);
  const end = new Date(
    start.getTime() + (hang.durationMinutes ?? 90) * 60 * 1000,
  );
  const summary = hang.placeName
    ? `Hang at ${hang.placeName}`
    : "Hang (via The Crew)";
  return {
    summary,
    location: hang.placeAddress ?? undefined,
    description:
      hang.recapNote ??
      `A hang scheduled via The Crew. Vibe: ${hang.vibe ?? "chill"}.`,
    start: { dateTime: start.toISOString() },
    end: { dateTime: end.toISOString() },
  };
}

// Push (create or patch) the hang as an event on the host's primary Google
// Calendar. If the hang already has a gcalEventId we PATCH that event so
// repeat pushes don't create duplicates; otherwise we POST a new event and
// persist the returned id back onto the hang row.
export async function pushHangToGoogleCalendar(
  userId: number,
  hangId: number,
): Promise<PushResult> {
  const [hang] = await db.select().from(hangs).where(eq(hangs.id, hangId));
  if (!hang || hang.hostUserId !== userId) {
    return { ok: false, reason: "not_found" };
  }
  if (!hang.scheduledAt) {
    return { ok: false, reason: "no_scheduled_at" };
  }
  const event = buildEventBody(hang);
  const existingEventId = hang.gcalEventId;
  const r = await googleApiCall(userId, "calendar", (accessToken) => {
    const url = existingEventId
      ? `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(existingEventId)}`
      : "https://www.googleapis.com/calendar/v3/calendars/primary/events";
    return fetch(url, {
      method: existingEventId ? "PATCH" : "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(event),
    });
  });
  if (!r) {
    return { ok: false, reason: "not_connected" };
  }
  // If a previously-stored event was deleted on Google's side, fall back to
  // creating a fresh one rather than reporting failure forever.
  if (existingEventId && (r.status === 404 || r.status === 410)) {
    try { await r.arrayBuffer(); } catch { /* ignore */ }
    const create = await googleApiCall(userId, "calendar", (accessToken) =>
      fetch(
        "https://www.googleapis.com/calendar/v3/calendars/primary/events",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify(event),
        },
      ),
    );
    if (!create || !create.ok) {
      const detail = create ? await create.text().catch(() => "") : "";
      logger.warn(
        { userId, hangId, status: create?.status, body: detail.slice(0, 300) },
        "Google Calendar recreate after stale id failed",
      );
      return {
        ok: false,
        reason: "api_error",
        status: create?.status,
        detail: detail.slice(0, 300),
      };
    }
    const json = (await create.json()) as { id?: string; htmlLink?: string };
    const eventId = json.id ?? "";
    const eventUrl = json.htmlLink ?? "";
    if (eventId) {
      await db.update(hangs).set({ gcalEventId: eventId }).where(eq(hangs.id, hangId));
    }
    return { ok: true, eventId, eventUrl, updated: false };
  }
  if (!r.ok) {
    const txt = await r.text().catch(() => "");
    logger.warn(
      { userId, hangId, status: r.status, body: txt.slice(0, 300) },
      "Google Calendar API error",
    );
    return { ok: false, reason: "api_error", status: r.status, detail: txt.slice(0, 300) };
  }
  const json = (await r.json()) as { id?: string; htmlLink?: string };
  const eventId = json.id ?? existingEventId ?? "";
  const eventUrl = json.htmlLink ?? "";
  // Persist the id on the first successful POST so subsequent pushes patch.
  if (!existingEventId && eventId) {
    await db.update(hangs).set({ gcalEventId: eventId }).where(eq(hangs.id, hangId));
  }
  return { ok: true, eventId, eventUrl, updated: Boolean(existingEventId) };
}
