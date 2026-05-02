# The Crew

**A friendship operating system for adults.**
*Built for the Replit 10 Buildathon · 24 hours · May 2, 2026*

---

## Executive summary

The Crew is a personal CRM for the people you already love, built around three things most friendship apps refuse to do: **count the hours**, **pick the place**, and **kill the group chat**.

It is, in one sentence: *Monica HQ for the AI era — the personal CRM that does the friendship math, picks the third place, and replaces messy group chats with personalized 1:1 invites.*

The architecture is **hybrid**: a native iOS host app built via **Replit Mobile (React Native + Expo)** for the user doing the planning — where contacts, calendar, voice memos, push notifications, and iMessage all live as first-class native integrations — and a **web RSVP page** for invitees, who tap a link from an SMS and land on a thoughtful 1:1 invitation page without installing anything. Both surfaces share one Replit Postgres backend.

Three sponsor APIs do load-bearing work: **Anthropic Claude** writes a different invite for each person and scores venues for "talk-friendliness," **Google Cloud** powers contact import (People API), email delivery (Gmail API), calendar event creation (Calendar API), and venue search (Places API), and **RevenueCat** gates the Pro features behind a paywall that ships in v1.

The product is built by Tarik Moody — 53, twenty years in Milwaukee, introvert, a Black man whose closest friends are scattered across the country and the globe. He is the user. That is the unfair advantage. This document is the spec.

---

## The story

I'm 53. I've lived in Milwaukee almost twenty years. I have hosted Rhythm Lab Radio for two decades, I run The Intersection newsletter, I host a food podcast called This Bites with Ann Christenson, and I do not have a single close male friend who lives in this city. Most of mine are scattered now — across the country and the globe. I'm an introvert. The things I care about — Japanese sake, ambient jazz on vinyl, civic technology in Black communities, modernist Black architects — are not bar conversations.

When the friends I do have try to get together, what happens is what happens to everyone. A group chat appears with six people in it, half of whom I don't know. Someone says *yo who's in for Saturday*. Three people don't respond. Someone proposes a different idea. The plan dies in 48 hours. I close the thread feeling worse than I did when it started.

Facebook Events, the supposed adult alternative, are colder than the group chat. They are designed to broadcast, not to invite. I never feel like the host wants me there specifically — I feel like I am one item on a distribution list.

I am building The Crew because I am not the only one. Fifteen percent of American men report having zero close friends, up fivefold since 1990 (Survey Center on American Life, 2021). The U.S. Surgeon General called this an epidemic in 2023. The science is settled. The product is not.

---

## The problem

The problem is not loneliness in the abstract. It is three specific failures of every existing tool:

**Failure 1: No tool counts the hours.** Friendship has a measurable shape — University of Kansas researcher Jeffrey Hall published peer-reviewed work in 2018 showing that adult friendships move through definable stages at definable hour-thresholds, and that *leisure time* is what counts, not co-presence at work. Nothing on the market — not Monica, not Bumble BFF, not any contacts app — surfaces the running total.

**Failure 2: No tool picks the place.** Maps and Yelp are optimized for restaurants and bars. Nothing is optimized for *a 90-minute platonic hangout that respects an introvert's nervous system*. The phrase "third place" exists in the literature; it does not exist in any consumer product.

**Failure 3: Group chats replace plans.** They do not produce them. Once a chat has more than four people in it, hosting collapses into chorus and the plan dies. Facebook Events feel like distribution lists. There is no software in the middle that handles *individual invitations to a shared plan*.

The Crew addresses all three.

---

## The science

These four anchors are the evidence base. Every feature in the product traces back to at least one of them.

### Hall (2018) — the friendship hours

Jeffrey Hall, Associate Professor of Communication Studies at the University of Kansas, published a study in the *Journal of Social and Personal Relationships* establishing that adult friendships develop on a measurable hours-spent curve. Roughly 50 hours of leisure time moves an acquaintance to a casual friend. About 90 hours moves a casual friend to a friend. More than 200 hours is required for a close friend. Crucially, hours spent working together do *not* count in the same way — friendship is a function of leisure activity and everyday talk, not co-presence (Hall, 2018).

**Product implication:** Hall hours are the central metric in The Crew. Every contact has a running total of leisure hours logged. Visualizations show progress against the next threshold. Voice memos and async leisure-talk count too — a 30-minute phone call with a friend in another city is more leisure-time-with-them than 8 hours sharing an office.

### Dunbar — the layered network

Robin Dunbar, evolutionary psychologist at Oxford, has spent decades demonstrating that human social networks are layered, not flat. The cumulative-layer numbers — about 5, 15, 50, 150 — represent your support clique, sympathy group, affinity group, and meaningful-relationship ceiling. The inner five receive about 40 percent of your total social effort; the inner fifteen receive about 60 percent (Dunbar, multiple papers; British Academy talk, 2020). These are not aspirational numbers. They are constraints.

**Product implication:** The Crew organizes your contacts in three rings — Inner 5, Sympathy 15, Affinity 50 — with different expected cadences for each. Drift detection is calibrated by ring. You don't need to talk to your Affinity 50 weekly; you do need to talk to your Inner 5 every couple of weeks or you start to lose them.

### Survey Center on American Life (2021) — the male friendship recession

The American Perspectives Survey, run by Daniel Cox at the Survey Center on American Life, established the demographic shape of the crisis. Among American men, the share with at least six close friends fell from 55 percent in 1990 to 27 percent in 2021. The share with no close friends at all rose from 3 percent to 15 percent — a fivefold increase. Single, unmarried men are the worst off; about one in five report having zero close friends (Survey Center on American Life, 2021).

**Product implication:** The Crew's primary user persona is a man over 35. Marketing language, default photography, example contacts — all calibrated for him. Women are welcome and the product works for them too; the *aesthetic* and *defaults* are calibrated for a demographic that has been failed worst.

### U.S. Surgeon General (2023) — the public-health stakes

In May 2023, U.S. Surgeon General Vivek Murthy published an 81-page advisory titled *Our Epidemic of Loneliness and Isolation*. The headline finding: chronic disconnection is associated with mortality risk comparable to smoking 15 cigarettes a day, plus a 29 percent increased risk of heart disease, a 32 percent increased risk of stroke, and a 50 percent increased risk of dementia in older adults. The advisory frames social connection as a public-health priority on par with tobacco and obesity (Office of the Surgeon General, 2023).

**Product implication:** This is the stakes line. The Crew uses it once, in the demo, and then earns the user's continued attention by *being useful*, not by drumming the loneliness narrative. Nobody wants an app that reminds them they're lonely.

---

## What we take from Monica HQ — and what we don't

Monica HQ is an open-source personal relationship management (PRM) system maintained by Régis Freyd and Alexis Saettler, with 24,000+ GitHub stars and a thoughtful, principled philosophy. The founders describe it as "a CRM for your friends and family" — a private place to document your life and the people in it (monicahq/monica, 2026).

We owe Monica a real intellectual debt. Several of The Crew's core ideas — contact profiles with notes, "how we met" fields, family/relationship metadata, activity logs, custom labels, and the entire "PRM for personal life" framing — were articulated by Monica years ago. We credit them explicitly in the product and in the README.

But Monica makes a deliberate philosophical choice that creates the entire opening for The Crew. From their own README:

> Monica is not a smart assistant. It won't guess what you want to do. It's actually pretty dumb: it will only send you emails for the things you asked to be reminded of. Monica does not have built-in AI with integrations like ChatGPT.

This is honorable design. It is also, as of 2026, a missed opportunity. The Crew is the AI-native version of the same idea.

### What we take

| Monica feature | How The Crew uses it |
|---|---|
| Contact profiles with rich notes | Same model: name, photo, "how we met," family, custom notes |
| Activity logs (Monica calls them Activities) | Renamed Hangs; powers the Hall-hours engine |
| Birthday and reminder system | Folded into the cadence/drift detection |
| Labels and custom fields | Used for narrow-obsession tagging and locality (local/diaspora) |
| Privacy-first, your-data-is-yours stance | We honor it: data export is in v1, no ad model ever |
| The "PRM for friends and family" framing | This is the mental anchor we hand to judges and users |

### What we don't take, and why

| Monica position | The Crew position |
|---|---|
| No AI. Will not guess. | Claude is a load-bearing copilot — writes invites, scores venues, resolves conflicts. |
| Solo journal, not social. | The Crew does not become a social network, but it *acts* — it sends invites and orchestrates plans. |
| Self-host first; SaaS optional. | Hosted-first via Replit Deployments. Self-host comes later, maybe, if there's demand. |
| Pretty dumb on purpose. | Pretty smart on purpose, with explicit user control over every AI suggestion before it ships. |

### The legal note

Monica is licensed under AGPL-3.0. The Crew does not fork or copy Monica's codebase. Inspiration at the feature and philosophy level is fair; copying source under AGPL would force The Crew to be AGPL too, which conflicts with a hosted-SaaS model. Our schema, code, and UI are written from scratch. The README will credit Monica HQ as a clear influence and link to their project.

---

## Product overview

The Crew is one product, built around one core entity: the **Hang**.

Everything else — contacts, tiers, voice memos, narrow obsessions — is metadata that makes Hangs better. The user opens the app, taps + New Hang, picks people, picks a place, picks a time, and ships personalized invitations. That is the whole product.

Two modes are *implicit* in the design rather than explicitly toggled. A contact tagged as "diaspora" gets different default verbs (Send a voice memo, When are you next in town?) than a contact tagged as "local" (Plan a Hang, Suggest a place near you). Same data, same screens, contextual affordances.

---

## The core workflow: Plan a Hang

A complete Hang lifecycle runs through six steps.

1. **Pick attendees.** Multi-select from your contacts list. Each contact card shows tier, last-hang-age, and locality. The host sees everyone they could invite, sorted by drift (longest unseen first by default).
2. **Pick the place.** Four options: let Claude suggest from Google Places using the talk-friendliness rubric, search the map directly, pick someone's home, or type freeform. The recommender is opinionated; the input is not.
3. **Pick the time and vibe.** Single date/time picker, duration selector, vibe tag (chill / catch_up / activity / celebration). The vibe tag flows into the invite-generator prompt.
4. **Review the invites.** Claude generates a different SMS-card for each attendee, drawing on each contact's history, family notes, and shared obsessions. The host can edit any of them inline before sending. **This is the screenshot moment.**
5. **Send.** Each invite ships through a 1:1 channel — `sms:` deep link, `mailto:`, or copy-to-clipboard — with a unique RSVP URL. No invitee sees any other invitee's contact info.
6. **Track and resolve.** The host's Hang Dashboard updates as RSVPs arrive. If anyone proposes an alternate time, Claude suggests a resolution. Once locked, a final confirmation goes out — again, personalized per recipient.

---

## The anti-group-chat pattern

The defining differentiator. Every other "let's hang out" tool collapses planning into a group chat or a broadcast event. The Crew separates *invitation* (personal, 1:1, contextual) from *plan* (singular, host-owned, locked).

```
GROUP CHAT (today)
  Host: "yo who's in for saturday?"
    ↓
  6 people see everyone's number
  Marcus (your actual friend): silent, doesn't want to look uncool
  Random plus-one: hijacks with a different idea
  Host: shrug
  Plan: dies

THE CREW (anti-pattern)
  Host picks contacts individually from PRM (last-seen + tier visible)
    ↓
  Each contact gets a 1:1 invite tailored to them:
    "Marcus — 87 days. Sat 2pm, Boswell Books, 90 min, no agenda.
     The boys good? — Tarik"
    ↓
  Each replies privately: in / out / propose-different-time
    ↓
  Host's dashboard: who's in, conflicts, AI-suggested adjustments
    ↓
  Final plan: ONE clean invite goes to confirmed attendees with the place locked
```

Three things this pattern produces that group chats cannot:

- **Context-rich invites.** Marcus sees a note about his kids. Dre sees a music reference. Carlos gets the home-vibe ask. Same plan, four different doors in.
- **Private RSVPs.** Marcus can decline without performing for the chat. The friction of "I don't want to look uncool" disappears.
- **Host clarity.** The dashboard shows actual state — who's in, who's out, who proposed an alternate. Group chats hide this in scrollback.

---

## The personalized invite engine

The single Claude prompt that powers the wow moment. Locked text, ready for production:

```
You are writing a 1:1 SMS invite from <<HOST>> to <<CONTACT>>.

Constraints:
- 2-3 lines max.
- Warm but not corny.
- Reference one specific shared detail from history if appropriate.
- End with a clear ask.

Context:
- Days since last hangout: <<DAYS>>
- Last hangout: <<LAST_PLACE>>, <<LAST_ACTIVITY>>
- Notes about this person: <<NOTES>>
- Their kids/partner names if known: <<FAMILY>>
- The plan: <<PLACE>> on <<DATE>>, <<DURATION>>
- The vibe: <<VIBE>> (chill / catch_up / activity)

Output the message text only. No preamble, no quotes.
```

### Four sample outputs (the demo cards)

These are the four invites the demo will show simultaneously, all generated from the same prompt with different inputs.

**To Marcus** (Inner 5, 87 days, kids Theo and Sam):
> Marcus — 87 days is too long. Boswell Saturday 2pm, browse for 90 then we go. The boys still tearing up the house? Yes/no.

**To Dre** (Sympathy 15, 41 days, last met at jazz show):
> Dre — Bryant's, Saturday 5, just us. They got that '63 Coltrane spinning lately, figured you'd want to hear it. In?

**To Carlos** (Inner 5, 124 days, daughter Lucia):
> Carlos — long overdue. Saturday afternoon at my place, coffee and the new Wynton. Bring Lucia if you want, no pressure either way.

**To Jamal** (Sympathy 15, 19 days, civic-tech connection):
> Jamal — Lake Park walk Saturday 11am, Colectivo after. Need to hear what happened at the council meeting. You free?

Each invite reflects a different relationship depth, a different shared history, and a different kind of ask. None of these could come out of a group chat. All of them come from one host pressing "Generate."

---

## The place rubric

The Crew is not anti-bar. It is anti-shouting. Every venue gets scored — bars, cafes, restaurants, parks, bookstores — on the same rubric.

The Claude prompt:

```
You are scoring a venue for a 90-minute platonic hangout 
between two adult friends.

Score 0-100 across these dimensions, then return one overall score:
- Quiet enough to hold a conversation without raising your voice (0-30)
- Lingerable: staff won't push you out after one drink (0-20)
- Not optimized for a different purpose (e.g., loud sports bar, 
  fast-casual takeout) (0-20)
- Has seating that supports two people facing each other (0-15)
- Open at hangout-friendly times (afternoon, early evening) (0-15)

Return JSON only:
{ "score": int, "rationale": "one sentence", 
  "best_time": "e.g., Saturday 2pm", "tags": ["quiet","afternoon"] }

Reviews: <<<REVIEWS>>>
Hours: <<<HOURS>>>
```

A quiet whiskey bar at 3pm on a Tuesday scores high. The same bar at 10pm Saturday scores low. Boswell Books scores 91. A sports bar on game night scores 22. The rubric is honest about what makes places good for talking, regardless of category.

### The Milwaukee seed corpus

Twenty-five places I know personally, scored before the demo. This is the unfair-advantage data layer — nobody else in the buildathon has this. Categories include:

- Quiet bars: Bryant's Cocktail Lounge, At Random, Lost Whale (afternoons)
- Breweries with conversation-friendly patios: Lakefront, Eagle Park, Vennture
- Cafes: Pilcrow, Anodyne, Stone Creek Downer, Coffee Makes You Black, Sherman Phoenix
- Bookstores and lingerable spaces: Boswell, Lion's Tooth
- Listening rooms and record shops: Bullseye, Lilliput, Acme Records
- Sake and quiet spirits: Niwa, Boone & Crockett
- Outdoors: Lake Park, Forest Home Cemetery, Three Bridges Park
- Restaurants where two-tops can linger: Birch (early), Lupi & Iris (early), Dorsia bar

Each place gets a hand-edited score before the demo, overriding any AI miscalibration. This is the corpus moat.

---

## Features (locked v1)

### Imports
- **Apple Contacts (native)** — `expo-contacts` reads the iPhone address book directly: name, photo, phone, email, birthday, custom fields. Primary path for iOS users. One-tap, no upload.
- **Google Contacts (People API)** — the "fast button" for Google-account users. OAuth flow.
- **vCard (.vcf) upload** — universal fallback. Works on web, iCloud.com, Outlook, Yahoo, ProtonMail, anything that exports a `.vcf`.

### Contacts
- Full PRM-style profile: photo, phone, email, address, birthday, "how we met," family/partner notes, freeform notes
- Tier badge: Inner 5 / Sympathy 15 / Affinity 50 / Unranked
- Locality flag: Local / Diaspora (auto-set from city, user-editable)
- Narrow-obsession tags: free-text array
- Hang history with running Hall-hours total
- Drift indicator: pulse warning when cadence exceeds tier threshold

### Plan a Hang (the four-step wizard)
1. Pick attendees (multi-select)
2. Pick place (Suggest / Search / Home / Custom)
3. Pick time, duration, vibe
4. Review and edit personalized invites; send

### Hang Dashboard
- Real-time RSVP state per invitee
- Conflict resolution suggestions from Claude when alternates are proposed
- Lock-and-confirm flow

### Public RSVP page
- Branded page at `/r/{token}` — accessible without account or install
- Shows the host's personal note, the place, the time, three buttons (Yes / No / Suggest other time)

### Hang Recap (the loop-closer)

The post-hang screen. After a Hang's `scheduled_at` passes, the host lands here to log it. **This is the screen that makes Hall hours visible**, and it's the demo's emotional payoff.

```
HANG RECAP — Saturday May 9
Boswell Books · 2:00 → 3:30 pm · 90 min

  Marcus    +1.5 hours    142 → 143.5     close-friend at 200
  Dre       +1.5 hours     68 → 69.5      friend at 90

  ┌────────────────────┐
  │  📸 Add one photo  │   ← optional, single tap, native picker
  └────────────────────┘

  ┌────────────────────┐
  │  📝 One line note  │   ← optional: "the conversation about Carlos's dad"
  └────────────────────┘

       Inner 5 ring updated · Carlos still drifting (124 days)
       [ Plan a hang with Carlos → ]
```

The components, in priority order:

1. **The hours moved** — for each attendee, render a horizontal "ruler" with Hall's three threshold ticks (50 / 90 / 200), the prior position in ink, and the increment added today highlighted in terracotta. A single accent-colored sliver per friend is the entire emotional payoff: *"I moved this friendship 1.5 hours along the spectrum today."*
2. **Optional single photo** — `expo-image-picker` for native, file input for web. Stored as a single blob on the Hang record. Renders polaroid-style with a hand-drawn caption. Skippable.
3. **Optional one-line note** — italic Fraunces, accent left-rule, written in the host's voice. The "memory anchor" that makes the recap a journal entry, not a form. Skippable.
4. **Drift indicator + next-move CTA** — surfaces the most-drifting contact in the host's Inner 5 with a one-tap "Plan a hang with [name]" button. Closes the loop into the next planning cycle.

**Why this isn't a Partiful-style shared photo album.** Partiful's album fits party events with 20 people taking posed photos. The Crew's typical Hang is two adult men having coffee. Two adult men do not take photos at coffee. The Hang Recap optimizes for the *actual* Hang shape — small, intimate, conversational — and reinforces The Crew's unique angle (Hall hours math) instead of imitating someone else's. Multi-attendee shared albums move to Pro for larger group hangs in a future version.

### Integrations

The Crew presents a **Mesh-style integrations menu** — a clean grid of connectable services, each clearly marked as Live, Pro-tier, or Not Possible. The menu itself is a feature: it signals product maturity, sets expectations honestly, and gives RevenueCat clear upsell hooks.

Inspired by Mesh (me.sh), which built a beautifully designed integrations catalog as a native macOS/iOS app. Going native via Replit Mobile means most of what Mesh achieves is now achievable for The Crew too — direct phone contact reads, native iMessage send, native calendar read/write, native voice memos. A handful of integrations remain genuinely impossible at the platform level (Meta-API restrictions, iOS sandbox rules) and we mark those honestly rather than promise vapor.

#### Live in v1

| Integration | What it does | Surface |
|---|---|---|
| **Apple Contacts** | Native read of the iPhone address book — phone, email, photo, birthday, custom fields | Native (`expo-contacts`) |
| **Google Contacts (People API)** | One-click "Fast import" path for Google users | Native + Web |
| **vCard (.vcf) upload** | Universal fallback for any address book that exports a `.vcf` | Native + Web |
| **iMessage / SMS send** | Native send via Messages app — routes as iMessage automatically when both parties are on iPhone | Native (`expo-sms`) |
| **WhatsApp send** | Native deep-link send for diaspora friends. `whatsapp://send` on iOS | Native (deep link) |
| **`tel:` phone calls** | One-tap dial from any contact card. Log the call afterward — minutes count toward Hall hours | Native + Web |
| **Gmail (send)** | Personalized invites delivered as email for contacts whose `preferred_channel` is email | Native + Web |
| **Apple Calendar** | Native read/write — captures Apple, Google, and Outlook calendars merged on the device | Native (`expo-calendar`) |
| **Google Calendar (create event)** | When a Hang locks, an event is auto-created on the host's calendar with all confirmed attendees | Native + Web |
| **`.ics` calendar export** | Universal "Add to calendar" download on the public RSVP page | Web (works for all) |
| **Voice memos** | Record and send a 60-second voice memo to a contact. Critical for diaspora hours | Native (`expo-av`) |
| **Push notifications** | "Marcus replied yes." "Carlos drifting — last hang 124 days." Opt-in per contact | Native (`expo-notifications`) |
| **Google Places** | Venue search and reviews powering the talk-friendliness rubric across 25 curated MKE places | Backend |
| **Anthropic Claude** | Personalized invite copy, venue scoring, conflict resolution, bio enrichment | Backend |
| **RevenueCat** | Subscription billing for Pro tier | Backend |

#### Coming in Pro

| Integration | What it does | Why Pro |
|---|---|---|
| **Bio enrichment (Social Fetch API)** | Paste a contact's Instagram or LinkedIn handle → fetch public bio → Claude proposes obsession tags for one-click approval | Per-request API cost |
| **Diaspora time-zone helper** | "Sunday 8pm your time = Tuesday 9am Marcus's time. Bad. Saturday 11am = noon his time. Good." | Compute + UX |
| **Calendar free/busy lookup** | When picking a Hang time, see who among invitees is likely free | Calendar OAuth scope |
| **Group hangs >4 people** | Free tier caps group size at four. Pro unlocks larger gatherings. | Throttle |
| **Unlimited contacts and Hangs** | Free tier: 25 contacts, 5 Hangs/month. Pro: unlimited. | Engagement gating |

#### Not possible (and why)

| Integration | Why not |
|---|---|
| **Facebook friend list / events** | Meta deprecated the Friends data API in 2015 and progressively cut off Groups, Pages, and friend-graph access through 2024. There is no path to friend-graph data for a third-party app in 2026 — even with a native iOS app. |
| **Instagram followers / DMs** | The Basic Display API was deprecated December 2024. The Graph API is Business/Creator only and grants no friend-graph data for personal use. Same root cause as Facebook. |
| **iMessage history reading** | iOS sandboxes apps from reading other apps' data. Mesh works around this only because it's a native macOS app reading a local SQLite file directly — iOS will never grant that capability to a third-party app. We can *send* via `expo-sms`; we cannot read message history. |
| **Other apps' notifications** | iOS does not allow third-party apps to read incoming notifications from other apps. This entitlement exists only for accessibility tools and Apple does not grant it for friendship-management use cases. Architecturally off-limits. |



---

## Architecture

### Stack

The Crew is a **hybrid app**: a native iOS host application for the planner (Tarik), and a web RSVP page for the recipient (Marcus). Both share one Replit Postgres backend.

**Native host app (iOS via Replit Mobile):**
- React Native + Expo, scaffolded by Replit Agent's mobile builder
- Live phone preview during development via Expo Go (QR-code pairing)
- Native modules: `expo-contacts`, `expo-sms`, `expo-calendar`, `expo-av`, `expo-notifications`
- Distribution: TestFlight for the demo build, App Store path open for v1.1
- Auth: Replit Auth shared with the web surface

**Web RSVP page:**
- Next.js + Tailwind, scaffolded by Replit Agent's web builder
- Lives at `https://thecrew.replit.app/r/{rsvp_token}` — no auth, no install
- Mobile-first design (480px max-width envelope), works on any device
- Generates `.ics` files for universal calendar add

**Shared backend (one Postgres):**
- Replit Postgres + Drizzle ORM
- Replit Auth for the host
- Anthropic Claude via Replit Power mode (Claude Opus 4.7)
- Google Places, People, Gmail, Calendar APIs
- RevenueCat via Replit's native integration
- Deployment: Replit Autoscale for the web RSVP, Expo build for the native app

### Architecture overview

```
   Tarik's iPhone (native, via Expo)        Recipient's phone (web)
   ┌─────────────────────────┐              ┌─────────────────────────┐
   │ Apple Contacts (read)   │              │  /r/{rsvp_token}         │
   │ Hang planning           │              │  Personal note           │
   │ Voice memo recording    │     SMS      │  Yes / No / Alt-time     │
   │ Calendar event creation │   ────►      │  .ics download           │
   │ iMessage send           │              │  No login, no install    │
   │ Push notifications      │              │                          │
   └─────────────────────────┘              └─────────────────────────┘
                  │                                       │
                  └────────────► Replit Postgres ◄────────┘
                                       │
                          ┌────────────┴────────────┐
                          │                         │
                  Anthropic Claude          Google Cloud APIs
                  (4 use cases)        (Places, People, Gmail, Calendar)
```

The split matters. The host needs heavyweight native capabilities (read contacts, write calendar, record voice). The recipient should not have to install anything — they just got an SMS from a friend; the bar to engagement must be one tap. That's why the RSVP surface is a thoughtfully designed web page, not a "download our app" wall.

### Data model

```
User: id, email, name, phone, address, voice_memo_consent

Contact:
  id, user_id, name, photo_url, phone, email,
  preferred_channel: enum('sms' | 'email' | 'phone' | 'any'),
  social_handles: jsonb,             -- { instagram, linkedin, twitter }
  tier: enum('inner_5' | 'sympathy_15' | 'affinity_50' | 'unranked'),
  locality: enum('local' | 'diaspora'),
  city, address,
  how_we_met: text,
  family_notes: text,
  obsessions: text[],
  notes: text,
  birthday: date

Hang:
  id, host_user_id, place_name, place_address, place_id,
  place_kind: enum('suggested' | 'searched' | 'home' | 'custom'),
  scheduled_at, duration_minutes,
  vibe: enum('chill' | 'activity' | 'catch_up' | 'celebration'),
  status: enum('draft' | 'sent' | 'confirmed' | 'completed' | 'cancelled'),
  recap_photo_url: text,             -- nullable; single optional polaroid
  recap_note: text,                  -- nullable; one-line memory anchor
  recapped_at: timestamp             -- nullable; set when host completes the recap

Invitation:
  id, hang_id, contact_id,
  message_text,
  channel: enum('sms' | 'email' | 'phone' | 'copy'),
  rsvp_token,
  status: enum('drafted' | 'sent' | 'yes' | 'no' | 'maybe' | 'proposed_other'),
  proposed_alternate: text,
  responded_at: timestamp

HangLog:
  id, contact_id, occurred_at, duration_minutes,
  place_name, activity_description,
  was_in_person: boolean
```

Five tables, all small, all shippable in 24 hours.

### Sponsor map

| Sponsor | Use #1 | Use #2 | Use #3 | Use #4 |
|---|---|---|---|---|
| **Anthropic / Claude** | Personalized 1:1 invite copy | Talk-friendliness scoring on venue reviews | Conflict resolution on the host dashboard | Bio enrichment (Pro) — extracting obsession tags from public social bios |
| **Google Cloud** | Places API for venue search and reviews | People API for "fast" contact import | **Gmail API for email-channel invite delivery** | **Calendar API for auto-creating event holds** |
| **RevenueCat** | Pro paywall (voice memos, bio enrichment, WhatsApp, calendar free/busy, time-zone helper) | — | — | — |

**Four distinct Google Cloud APIs powering four genuinely different product moments.** That is the maximum-coverage version of "smart use of integrations" the Replit rubric rewards. Anthropic Claude has four use cases, all load-bearing. RevenueCat gates a clear, growing list of Pro features.

**A note on Replit itself.** The Crew uses Replit not as a host but as a *platform* — Replit Auth, Replit Postgres, Replit Power mode (Claude Opus 4.7), Replit Autoscale Deployment, and **Replit Mobile (React Native + Expo + Expo Go preview + TestFlight publishing)**. The Replit Mobile flow is the unlock that lets a one-day build ship a native iOS app distributable via TestFlight at the end of the 24 hours. That itself is a "smart use of Replit features" rubric line.

A note on Social Fetch (socialfetch.dev): not a sponsor, but a useful third-party API for the bio-enrichment Pro feature. Used carefully and with explicit user consent — only when the user pastes a handle they want enriched, and only on public profile bios. We do not browse, scrape friend lists, or harvest data without intent.

---

## The 24-hour build timeline

The order matters. **Web RSVP page is built first** because it's the demo's hero shot for the recipient view, has fewer moving parts, and a deployed web URL gives you a Replicash-magnet to share in Discord by hour 6. **Native iOS host app is built second**, sharing the same backend.

| Hour | Milestone | Why this order |
|---|---|---|
| 0–1 | curl-test all APIs: Google Places, People, Gmail, Calendar, Anthropic. Parse a sample vCard. | Don't build on broken APIs. |
| 1–3 | Replit Agent (web): scaffold Next.js + Tailwind + Replit Auth + Postgres. Define the 5-table schema. | Foundation, shared backend. |
| 3–6 | **Public RSVP page** at `/r/{token}` with the editorial design from the mockup. `.ics` download. Host dashboard with real-time RSVP state. | Demo's recipient-side hero shot. Shareable URL goes live. |
| 6–8 | Gmail API + Google Calendar API integration on the backend. Server-side invite generation with Claude. | Sponsor surface area. |
| 8–10 | Place rubric: pre-cache the Milwaukee 25-list with Claude-scored talk-friendliness. Static JSON for the demo. | Saves API time later, hand-quality data. |
| 10–13 | **Switch to Replit Mobile (Expo).** Scaffold the React Native host app sharing the Postgres backend. Pair with Expo Go via QR for live preview on Tarik's phone. | The native pivot starts here. |
| 13–16 | Native screens: Contacts list (via `expo-contacts`), Contact profile, Plan-a-Hang wizard. Channel-aware send routing using `expo-sms` / `mailto:` / `whatsapp://`. | The native PRM bones. |
| 16–18 | **The four-card review screen with Claude-generated personalized invites.** Match the editorial design from the cards mockup. | The demo wow. |
| 18–19 | RevenueCat paywall stub + Integrations menu screen + **Hang Recap screen** (the loop-closer with hours-ruler, photo picker, note field) | Sponsor + product maturity + the demo's closing payoff. |
| 19–20 | Voice memo button (`expo-av` record + upload). Push notification setup (`expo-notifications`). Calendar event creation (`expo-calendar`). | Native-only wins that prove the platform. |
| 20–21 | Seed Tarik's real contacts. Pre-cache demo flow. Take screenshots. **Submit a TestFlight build** (3-click via Replit). | Demo prep + distribution claim. |
| 21–23 | Record the 60-second video on Tarik's iPhone running the actual TestFlight build. Write the LinkedIn post with three screenshots: cards, RSVP, integrations. Drop in Buildathon Discord. Bid Replicash. | Distribution. |
| 23–24 | Buffer. Submit. | Margin for fires. |

### Fallback plan if Replit Mobile breaks at hour 10

If the native scaffold is fighting back at hour 10–11, **abandon native and ship web-only.** The web RSVP page and host dashboard built in hours 3–10 are already enough for a strong demo. The native pivot is upside, not foundation. Web-only still hits all four sponsor categories — just with less of the integrations menu in the "Live in v1" column.

---

## The 60-second demo script

Filmed on Tarik's actual iPhone running the TestFlight build. The recipient view is shown phone-in-phone — a second device showing Marcus tapping the SMS link and landing on the web RSVP page. The Hang Recap card is the closing frame and the strongest emotional beat in the whole film.

| Time | Beat | Visual |
|---|---|---|
| 0–12s | Tarik on camera, holding his iPhone with the app already open. The hook. | "I'm 53. Twenty years in Milwaukee. I don't have a close friend who lives in this city. The ones I want to see — I see through messy group chats that die in 48 hours. I built something else." |
| 12–22s | App on screen. Tap "Import contacts." iOS native permission prompt appears. Allow. 47 contacts populate. Five get tagged Inner 5. | Native iCloud contact import — the iOS prompt itself signals "this is real." |
| 22–30s | Plan a Hang. Pick four friends. Last-hang ages visible. Pick Saturday 2pm. | Smooth taps on real iOS. |
| 30–44s | **Wow #1.** Four invite cards animate in side-by-side. Genuinely different from each other. | Marcus to Boswell, Dre to Bryant's, Carlos to home, Jamal to Lake Park + Colectivo. |
| 44–52s | Tap Send. Native iMessage compose sheet pops up with Marcus's number and the personalized text. Tarik hits send for real. **Cut to second phone:** Marcus's iPhone. The SMS arrives. He taps the link. The branded RSVP page loads. He taps "Suggest 3pm instead." Cut back to Tarik's app — Hang Dashboard updates in real time. Claude suggests "shift everyone to 3pm." | The anti-group-chat thesis in 8 seconds. |
| 52–60s | **Wow #2.** Time-skip. "Saturday came." The Hang Recap card slides in. Marcus +1.5 hours, ruler animates from 142 to 143.5 with the new sliver glowing terracotta. Dre's ruler too. The polaroid of two coffee cups appears. The note reads: *"the conversation about Carlos's dad."* The footer pulses: **Carlos still drifting · 124 days · Plan a hang with Carlos →**. Cut to Tarik. | "The Crew already knows where I'm going next." |

**Two wow moments, not one.** The four-card animation proves the personalization. The Hang Recap proves the *math*. Most submissions tomorrow will have one wow if they're lucky. Two is what wins a partner category.

---

## What's in Pro

The free tier is generous enough to ship the demo and the LinkedIn post — including voice memos and push notifications, which are unlocked by the native pivot. The Pro tier focuses on differentiated features that earn their cost: bio enrichment for narrow-obsession matching, the time-zone helper for diaspora friends, and group capacity for larger gatherings.

| Feature | Free | Pro ($4.99/mo) |
|---|---|---|
| Contacts | 25 | Unlimited |
| Hangs per month | 5 | Unlimited |
| Group hang size | Up to 4 invitees | Unlimited |
| Inner 5 ring | ✅ | ✅ |
| Sympathy 15 + Affinity 50 rings | — | ✅ |
| Personalized invite generation | ✅ (3/day) | ✅ (unlimited) |
| Voice memos to contacts | ✅ | ✅ |
| Push notifications for drift + RSVPs | ✅ | ✅ |
| Native calendar event creation | ✅ | ✅ |
| Hang Recap (single photo + note) | ✅ | ✅ |
| Group-shared photo album for 5+ person hangs | — | ✅ |
| Bio enrichment via Social Fetch (Instagram / LinkedIn) | — | ✅ |
| Diaspora-mode time-zone helper | — | ✅ |
| Calendar free/busy lookup across invitees | — | ✅ |
| Data export | ✅ | ✅ (always) |

---

## Risks and mitigations

| Risk | Likelihood | Mitigation |
|---|---|---|
| **Replit Mobile scaffold fights back at hour 10** | Medium | Web RSVP and host dashboard are built first (hours 3–10) and are demo-sufficient on their own. **Hard cutoff at hour 11**: if native isn't producing screens, ship web-only and keep the Live integrations list trimmed accordingly. |
| **Expo Go pairing issues on Tarik's iPhone** | Low | Replit's mobile flow uses standard Expo tooling. If pairing fails, fall back to running the app in iOS Simulator on Mac. |
| **TestFlight build doesn't ship in time for the demo video** | Medium | Demo can be filmed on Expo Go preview (which runs the actual native app); TestFlight is upside, not required. |
| **Native iMessage compose sheet rejects long messages** | Low | iOS limits SMS to ~160 chars per segment; our invites are 2–3 lines, well under. |
| **Replit Agent stuck on Google APIs auth** | Medium | curl-test in hour 0; have manual fallback with hardcoded credentials. |
| **Demo records something that looks like a Yelp clone** | Low (now) | Demo opens with native iCloud contact import (an iOS permission prompt that no web app can show). That alone separates it from web-only submissions. |
| **3 hours burned on perfect ring animations** | High | Hard-code SVG radii by hour 4; rings can be rough, the *insight* is the wow. In React Native, use `react-native-svg` for the rings — same approach. |
| **Voice memo recording permissions** | Low | `expo-av` handles iOS mic permission flows correctly out of the box. |
| **RevenueCat config blocks deploy** | Low | Skippable as last-mile; can ship without if hour 23 is on fire. |

---

## Appendix: References

- Cox, D. A. (2021). *American Men Suffer a Friendship Recession.* Survey Center on American Life. https://www.americansurveycenter.org/commentary/american-men-suffer-a-friendship-recession/
- Cox, D. A. (2021). *The State of American Friendship: Change, Challenges, and Loss.* Survey Center on American Life. https://www.americansurveycenter.org/research/the-state-of-american-friendship-change-challenges-and-loss/
- Dunbar, R. I. M. (2018). The anatomy of friendship. *Trends in Cognitive Sciences*, 22(1), 32–51.
- Dunbar, R. I. M. (2020). *10-Minute Talks: The Nature of Friendship.* The British Academy. https://www.thebritishacademy.ac.uk/podcasts/10-minute-talks-nature-of-friendship/
- Hall, J. A. (2018). How many hours does it take to make a friend? *Journal of Social and Personal Relationships*, 36(4), 1278–1296. https://journals.sagepub.com/doi/10.1177/0265407518761225
- Mesh (me.sh) (2024–2026). *Personal CRM and AI navigator for your network.* Native macOS / iOS / Windows / web. https://me.sh — referenced as positioning template for the integrations menu pattern; structurally different (native filesystem-access app vs. our web-first approach).
- monicahq/monica (2026). *Personal CRM. Remember everything about your friends, family and business relationships.* GitHub repository. https://github.com/monicahq/monica
- Office of the Surgeon General (2023). *Our Epidemic of Loneliness and Isolation: The U.S. Surgeon General's Advisory on the Healing Effects of Social Connection and Community.* U.S. Department of Health and Human Services. https://www.hhs.gov/sites/default/files/surgeon-general-social-connection-advisory.pdf
- Oldenburg, R. (1989). *The Great Good Place.* Marlowe & Company. (Conceptual basis for "third places.")
- Social Fetch (socialfetch.dev) (2026). *Unified social data API for SaaS teams.* https://www.socialfetch.dev — third-party API used in the Pro-tier bio-enrichment feature for narrow-obsession auto-tagging from public social profiles.

---

*The Crew · Built by Tarik Moody for the Replit 10 Buildathon · May 2, 2026*
