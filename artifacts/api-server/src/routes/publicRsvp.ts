import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { invitations, hangs, contacts, users } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { buildIcsFromHang } from "../lib/ics";

// Public RSVP page — mounted at the root of the API server (NOT under /api)
// per spec: GET /r/:token serves a mobile-first HTML page with Yes/No/Suggest
// buttons + .ics download. No auth required; the unguessable token is the
// authn material.
const router: IRouter = Router();

function escapeHtml(s: string | null | undefined): string {
  if (s == null) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatScheduled(d: Date | string | null): string {
  if (!d) return "Time to be confirmed";
  const date = d instanceof Date ? d : new Date(d);
  if (isNaN(date.getTime())) return "Time to be confirmed";
  return date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function notFoundPage(): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Invitation not found</title><style>body{font-family:Georgia,serif;background:#1a1d29;color:#f4f1e8;margin:0;padding:48px 24px;text-align:center}p{color:#8a8475;font-style:italic}</style></head><body><h1>This invitation isn't valid</h1><p>the link may have expired.</p></body></html>`;
}

function renderRsvpPage(opts: {
  token: string;
  hostName: string;
  contactName: string;
  messageText: string;
  placeName: string;
  placeAddress: string;
  scheduledLabel: string;
  durationMinutes: number | null;
  status: string;
  proposedAlternate: string;
  hasIcs: boolean;
  flash?: string;
}): string {
  const {
    token,
    hostName,
    contactName,
    messageText,
    placeName,
    placeAddress,
    scheduledLabel,
    durationMinutes,
    status,
    proposedAlternate,
    hasIcs,
    flash,
  } = opts;

  const alreadyResponded = ["yes", "no", "maybe", "proposed_other"].includes(status);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
<title>${escapeHtml(hostName)} invited you</title>
<style>
  :root {
    --ink: #1a1d29;
    --ink-2: #3a3d4a;
    --ink-3: #5a5d6a;
    --paper: #f4f1e8;
    --stone: #8a8475;
    --terracotta: #b34a2c;
  }
  *, *::before, *::after { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--ink);
    color: var(--paper);
    font-family: Georgia, "Times New Roman", serif;
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  .wrap { max-width: 520px; margin: 0 auto; padding: 28px 22px 96px; }
  .from { color: var(--stone); font-style: italic; font-size: 14px; margin-bottom: 14px; }
  .card {
    background: transparent;
    border: 1px solid var(--ink-2);
    border-radius: 14px;
    padding: 22px;
    margin-bottom: 18px;
  }
  .card.message { border-color: var(--terracotta); border-width: 2px; }
  .message-text { font-size: 17px; white-space: pre-wrap; }
  .meta-row { display: flex; gap: 10px; align-items: baseline; padding: 6px 0; }
  .meta-label { color: var(--stone); font-style: italic; min-width: 84px; font-size: 14px; }
  .meta-value { color: var(--paper); font-size: 15px; flex: 1; }
  h1.section {
    font-size: 13px;
    text-transform: uppercase;
    letter-spacing: 1.5px;
    color: var(--stone);
    font-weight: normal;
    margin: 28px 0 12px;
    font-family: -apple-system, system-ui, sans-serif;
  }
  form.rsvp { display: flex; flex-direction: column; gap: 10px; }
  button.opt {
    background: transparent;
    border: 1px solid var(--ink-2);
    color: var(--paper);
    padding: 14px 16px;
    border-radius: 12px;
    font-family: Georgia, serif;
    font-size: 16px;
    text-align: left;
    cursor: pointer;
  }
  button.opt:hover { border-color: var(--ink-3); }
  button.opt.primary { background: var(--terracotta); border-color: var(--terracotta); color: var(--paper); }
  .alternate { display: flex; flex-direction: column; gap: 10px; margin-top: 8px; }
  .alternate textarea {
    background: var(--ink);
    border: 1px solid var(--ink-2);
    border-radius: 10px;
    color: var(--paper);
    font-family: Georgia, serif;
    font-size: 15px;
    padding: 12px;
    min-height: 70px;
    resize: vertical;
  }
  .ics-link {
    display: inline-block;
    margin-top: 12px;
    color: var(--terracotta);
    text-decoration: none;
    font-size: 14px;
    font-style: italic;
  }
  .flash {
    background: var(--terracotta);
    color: var(--paper);
    padding: 12px 14px;
    border-radius: 10px;
    margin-bottom: 14px;
    font-size: 14px;
  }
  .responded {
    color: var(--stone);
    font-style: italic;
    margin-bottom: 14px;
    text-align: center;
  }
  .badge {
    display: inline-block;
    background: var(--terracotta);
    color: var(--paper);
    padding: 2px 10px;
    border-radius: 999px;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 1px;
    font-family: -apple-system, system-ui, sans-serif;
  }
</style>
</head>
<body>
<div class="wrap">
  ${flash ? `<div class="flash">${escapeHtml(flash)}</div>` : ""}
  <div class="from">From ${escapeHtml(hostName)}</div>

  <div class="card message">
    <div class="message-text">${escapeHtml(messageText) || "<em>(no message)</em>"}</div>
  </div>

  <div class="card">
    ${placeName ? `<div class="meta-row"><span class="meta-label">Where</span><span class="meta-value">${escapeHtml(placeName)}${placeAddress ? `<br/><span style="color:var(--stone);font-size:13px;">${escapeHtml(placeAddress)}</span>` : ""}</span></div>` : ""}
    <div class="meta-row"><span class="meta-label">When</span><span class="meta-value">${escapeHtml(scheduledLabel)}</span></div>
    ${durationMinutes ? `<div class="meta-row"><span class="meta-label">For</span><span class="meta-value">about ${Math.round(durationMinutes / 60)} hour${durationMinutes > 60 ? "s" : ""}</span></div>` : ""}
    ${hasIcs ? `<a class="ics-link" href="/r/${encodeURIComponent(token)}.ics">⟶ add to calendar (.ics)</a>` : ""}
  </div>

  ${
    alreadyResponded
      ? `<div class="responded">You already replied: <span class="badge">${escapeHtml(status.replace("_", " "))}</span>${proposedAlternate ? `<br/><br/>Suggested time: <em>${escapeHtml(proposedAlternate)}</em>` : ""}<br/><br/>Tap a different button below to update your reply.</div>`
      : ""
  }

  <h1 class="section">Your reply, ${escapeHtml(contactName.split(" ")[0] || contactName)}</h1>

  <form class="rsvp" method="post" action="/r/${encodeURIComponent(token)}/respond">
    <button class="opt primary" name="status" value="yes">I'm in</button>
    <button class="opt" name="status" value="maybe">Maybe</button>
    <button class="opt" name="status" value="no">Can't make it</button>
  </form>

  <h1 class="section">Or suggest another time</h1>
  <form class="rsvp alternate" method="post" action="/r/${encodeURIComponent(token)}/respond">
    <input type="hidden" name="status" value="proposed_other" />
    <textarea name="proposedAlternate" placeholder="e.g., Saturday afternoon, any Sunday">${escapeHtml(proposedAlternate)}</textarea>
    <button class="opt" type="submit">Send my suggestion</button>
  </form>
</div>
</body>
</html>`;
}

async function loadInvitation(token: string) {
  const [inv] = await db.select().from(invitations).where(eq(invitations.rsvpToken, token));
  if (!inv) return null;
  const [hang] = await db.select().from(hangs).where(eq(hangs.id, inv.hangId));
  if (!hang) return null;
  const [host] = await db.select().from(users).where(eq(users.id, hang.hostUserId));
  const [contact] = await db.select().from(contacts).where(eq(contacts.id, inv.contactId));
  return { inv, hang, host, contact };
}

router.get("/r/:token", async (req, res) => {
  // Express 5's `:token` greedily matches anything except `/`, so requests for
  // `/r/<token>.ics` land here too — branch on the suffix instead of relying
  // on a separate route definition that would never win.
  let rawToken = String(req.params.token);
  if (rawToken.endsWith(".ics")) {
    const token = rawToken.slice(0, -".ics".length);
    const data = await loadInvitation(token);
    if (!data) {
      res.status(404).type("text/plain").send("Invitation not found");
      return;
    }
    const ics = buildIcsFromHang({
      id: data.hang.id,
      placeName: data.hang.placeName,
      placeAddress: data.hang.placeAddress,
      scheduledAt: data.hang.scheduledAt,
      durationMinutes: data.hang.durationMinutes,
      hostName: data.host?.name ?? "The Crew",
    });
    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="hang-${data.hang.id}.ics"`);
    res.send(ics);
    return;
  }

  const token = rawToken;
  const data = await loadInvitation(token);
  if (!data) {
    res.status(404).type("html").send(notFoundPage());
    return;
  }
  res.type("html").send(
    renderRsvpPage({
      token,
      hostName: data.host?.name ?? "A friend",
      contactName: data.contact?.name ?? "you",
      messageText: data.inv.messageText ?? "",
      placeName: data.hang.placeName ?? "",
      placeAddress: data.hang.placeAddress ?? "",
      scheduledLabel: formatScheduled(data.hang.scheduledAt ?? null),
      durationMinutes: data.hang.durationMinutes ?? null,
      status: data.inv.status ?? "drafted",
      proposedAlternate: data.inv.proposedAlternate ?? "",
      hasIcs: true,
    }),
  );
});

router.post("/r/:token/respond", async (req, res) => {
  const token = String(req.params.token);
  const data = await loadInvitation(token);
  if (!data) {
    res.status(404).type("html").send(notFoundPage());
    return;
  }
  const rawStatus = String(req.body?.status ?? "");
  const allowed = new Set(["yes", "no", "maybe", "proposed_other"]);
  if (!allowed.has(rawStatus)) {
    res.status(400).type("html").send(notFoundPage());
    return;
  }
  const proposedAlternate =
    rawStatus === "proposed_other"
      ? String(req.body?.proposedAlternate ?? "").slice(0, 240)
      : null;

  await db
    .update(invitations)
    .set({
      status: rawStatus as "yes" | "no" | "maybe" | "proposed_other",
      proposedAlternate,
      respondedAt: new Date(),
    })
    .where(eq(invitations.rsvpToken, token));

  // Re-render the page with a confirmation flash so the invitee sees their
  // reply landed, and so they can switch their mind by tapping again.
  const flash =
    rawStatus === "yes"
      ? "You're in. Reply locked in."
      : rawStatus === "maybe"
        ? "Got it — marked as maybe."
        : rawStatus === "no"
          ? "Thanks for letting them know."
          : "Suggestion sent.";

  res.type("html").send(
    renderRsvpPage({
      token,
      hostName: data.host?.name ?? "A friend",
      contactName: data.contact?.name ?? "you",
      messageText: data.inv.messageText ?? "",
      placeName: data.hang.placeName ?? "",
      placeAddress: data.hang.placeAddress ?? "",
      scheduledLabel: formatScheduled(data.hang.scheduledAt ?? null),
      durationMinutes: data.hang.durationMinutes ?? null,
      status: rawStatus,
      proposedAlternate: proposedAlternate ?? "",
      hasIcs: true,
      flash,
    }),
  );
});

export default router;
