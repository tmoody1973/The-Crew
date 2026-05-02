// Shared iCalendar (.ics) generator. Used by:
//   - GET /api/hangs/:id/ics (host-authenticated download)
//   - GET /r/:token.ics (public download from the RSVP page)
//
// Keeping the formatter in one place ensures both endpoints emit byte-for-byte
// identical events, so calendar apps don't create duplicates when an invitee
// later imports the host's copy.

export type HangIcsInput = {
  id: number;
  placeName?: string | null;
  placeAddress?: string | null;
  scheduledAt?: Date | string | null;
  durationMinutes?: number | null;
  vibe?: string | null;
  recapNote?: string | null;
  hostName?: string | null;
};

function fmtUtc(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

// Per RFC 5545: commas, semicolons, and backslashes inside TEXT properties
// must be escaped, and newlines become literal \n.
function escapeIcsText(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

export function buildIcsFromHang(hang: HangIcsInput): string {
  let start: Date;
  if (hang.scheduledAt) {
    const parsed = hang.scheduledAt instanceof Date ? hang.scheduledAt : new Date(hang.scheduledAt);
    if (!isNaN(parsed.getTime())) {
      start = parsed;
    } else {
      start = new Date();
      start.setDate(start.getDate() + 1);
      start.setHours(19, 0, 0, 0);
    }
  } else {
    start = new Date();
    start.setDate(start.getDate() + 1);
    start.setHours(19, 0, 0, 0);
  }

  const duration = hang.durationMinutes ?? 90;
  const end = new Date(start.getTime() + duration * 60 * 1000);

  const summary = `Hang at ${hang.placeName ?? "TBD"}`;
  const description = hang.recapNote
    ? hang.recapNote
    : `${hang.vibe ?? "chill"} hang via The Crew${hang.hostName ? ` with ${hang.hostName}` : ""}`;
  const location = hang.placeAddress ?? hang.placeName ?? "";

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//The Crew//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:hang-${hang.id}@thecrew.app`,
    `DTSTAMP:${fmtUtc(new Date())}`,
    `DTSTART:${fmtUtc(start)}`,
    `DTEND:${fmtUtc(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `LOCATION:${escapeIcsText(location)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
