# The Crew — Personal CRM for Adult Friendships

A friendship operating system for adults, built for the Replit 10 Buildathon. Primary user: Tarik Moody, 53, Milwaukee.

## Architecture

**Monorepo** managed by pnpm with the following packages:

### Artifacts
- `artifacts/api-server` — Express 5 + Drizzle ORM + Postgres REST API (port 8080)
- `artifacts/mobile` — Expo + React Native app (port 18115)
- `artifacts/mockup-sandbox` — Vite component preview server

### Shared Libraries
- `lib/db` — Drizzle schema + Postgres client
- `lib/api-spec` — OpenAPI spec + Orval codegen config
- `lib/api-client-react` — Generated TanStack Query hooks
- `lib/api-zod` — Generated Zod schemas
- `lib/integrations-anthropic-ai` — Anthropic Claude client (via Replit AI Integrations proxy)

## Database Schema (lib/db/src/schema/crew.ts)

5 tables:
- `users` — app user (Tarik Moody, id=1, hardcoded)
- `contacts` — friends with tier, locality, Hall hours, last hang date
- `hangs` — planned hangouts with venue, time, vibe
- `invitations` — per-contact invite with RSVP token + status
- `hang_logs` — individual hang history per contact

## Key Features

### Hall Hours (Hall-hour friendship math)
- Thresholds: 50h (casual), 90h (friend), 200h (close)
- `totalHallHours` stored as integer (raw whole hours)
- After a recap, `Math.round(durationMinutes / 60)` whole hours are added
- `HallHoursRuler` component shows fill bar + gain animation after recap

### Dunbar Tiers
- `inner_5` — closest friends (drift threshold: 21 days)
- `sympathy_15` — good friends (45 days)
- `affinity_50` — acquaintances worth keeping (90 days)
- `unranked` — recently added

### Locality
- `local` — Milwaukee area
- `diaspora` — out-of-town (shown with blue dot + "diaspora" tag)

### Hang Flow
1. New Hang wizard (4 steps: crew, place, time, review)
2. Create hang → POST /api/hangs (auto-creates invitations)
3. Generate invites → POST /api/claude/generate-invites (Claude-powered, personalized per contact)
4. Edit + send via SMS
5. Recap → POST /api/hangs/:id/recap (logs Hall hours for all attendees)

### Milwaukee Venue Corpus
25 Milwaukee venues scored for talk-friendliness (0-100).
Top venues: Boswell Books (94), Lake Park (92), Pilcrow Coffee (91), Niwa (90), Coffee Makes You Black (89).
Categories: cafe, bar, brewery, bookstore, record-shop, outdoor, restaurant, community.

## API Routes

- `GET /api/contacts` — list all contacts
- `POST /api/contacts` — create contact
- `GET /api/contacts/:id` — get contact detail
- `PATCH /api/contacts/:id` — update contact
- `DELETE /api/contacts/:id` — delete contact
- `GET /api/contacts/:id/logs` — hang history
- `GET /api/hangs` — list all hangs (with invitations)
- `POST /api/hangs` — create hang
- `GET /api/hangs/:id` — get hang detail
- `PATCH /api/hangs/:id` — update hang
- `POST /api/hangs/:id/recap` — log Hall hours after hang
- `POST /api/hangs/:id/generate-invites` — Claude-generated personalized invites for all attendees of a hang
- `GET /api/invitations/:token` — JSON public RSVP data (kept for clients)
- `POST /api/invitations/:token/rsvp` — submit RSVP (JSON)
- `GET /r/:token` — public RSVP **HTML page** (mobile-first, ink/paper/terracotta editorial style; mounted at root and exposed externally via the api-server's `/r` path)
- `POST /r/:token/respond` — submit RSVP via form-encoded body, redirects back to the HTML page
- `GET /r/:token.ics` — calendar invite download (text/calendar; suffix-handled inline because Express 5 captures dots in `:token`)
- `GET /api/venues/search?q=&lat=&lng=` — Google Places Text Search when `GOOGLE_PLACES_API_KEY` is set, falls back to local Milwaukee corpus filter
- `PATCH /api/invitations/:id/message` — update invite text
- `GET /api/venues` — list all 25 Milwaukee venues
- `GET /api/venues/suggest` — top-scored venues (with optional category filter)
- `POST /api/claude/generate-invites` — Claude-generated personalized invites
- `POST /api/claude/score-venue` — Claude venue scoring
- `POST /api/claude/resolve-conflict` — Claude RSVP conflict resolution
- `POST /api/seed/demo` — seed Tarik + 4 demo contacts

## Mobile Screens

- `(tabs)/index.tsx` — Crew tab: contacts sorted by drift/tier/hours/name
- `(tabs)/hangs.tsx` — Hangs tab: upcoming + past hangs
- `(tabs)/venues.tsx` — Places tab: Milwaukee venues with category filter
- `(tabs)/settings.tsx` — Settings: user card, integrations matrix, demo seed
- `contact/[id].tsx` — Contact detail with Hall Hours Ruler, quick actions
- `contact/[id]/edit.tsx` — Edit contact
- `contact/new.tsx` — New contact form
- `hang/[id].tsx` — Hang detail with Claude invite generation
- `hang/[id]/recap.tsx` — Hang recap: log Hall hours + memory note
- `hang/new.tsx` — New hang wizard (4 steps)

## Key Components

- `HallHoursRuler` — animated progress bar with threshold ticks
- `ContactCard` — compact card with tier color, drift dot, obsessions
- `VenueCard` — venue card with score badge, tags, rationale
- `InviteCard` — editable invite text with send button

## Environment Variables Required

- `DATABASE_URL` — Postgres connection string
- `AI_INTEGRATIONS_ANTHROPIC_BASE_URL` — Replit AI Integrations proxy URL
- `AI_INTEGRATIONS_ANTHROPIC_API_KEY` — Replit AI Integrations key
- `EXPO_PUBLIC_DOMAIN` — set automatically in dev script

## Design System

- Primary / accent: terracotta `#C45E3C`
- Background: warm off-white `#F5F2EE`
- Typography: Inter (400/500/600/700)
- Radius: 12px cards
- Tier colors: inner5=terracotta, sympathy15=sage, affinity50=slate, unranked=warm gray

## Anthropic Model

`claude-sonnet-4-6` (do NOT use claude-opus-4-7 — does not support temperature params)

## Distribution

TestFlight / App Store distribution is in scope (listed in Settings integrations as "live"). Mobile artifact builds via Expo/EAS for iOS submission.

## Auth & Security Notes

- HMAC session tokens signed with `SESSION_SECRET`. The server fails to start in `NODE_ENV=production` if `SESSION_SECRET` is missing or shorter than 16 chars (dev falls back to a placeholder).
- `POST /api/seed/demo` returns demo credentials, so it is only enabled in non-production. To use it in production, set `ENABLE_DEMO_SEED=true`.
- Mobile auth token is stored in `expo-secure-store` (localStorage on web) and wired via `setAuthTokenGetter` in `_layout.tsx` + `AppContext`.

## Google OAuth (Gmail / Calendar / Contacts)

- Integration credentials live in Replit Secrets as `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET`. Stored refresh tokens are encrypted with `GOOGLE_OAUTH_TOKEN_ENC_KEY` (AES-256-GCM, 32 raw bytes base64-encoded). Do NOT rotate the enc key without a token-migration plan, or every previously-connected user will need to re-link.
- Redirect URI is derived in `artifacts/api-server/src/lib/googleOauth.ts#googleRedirectUri()` — it uses `GOOGLE_OAUTH_REDIRECT_URI` if set, else `https://${REPLIT_DEV_DOMAIN}/api/auth/google/callback`, else the first `REPLIT_DOMAINS` host. Whatever this resolves to must be registered EXACTLY in Google Cloud Console → APIs & Services → Credentials → (OAuth client) → Authorized redirect URIs. Mismatch → `Error 400: redirect_uri_mismatch` / "Access blocked".
- Active dev OAuth client lives in Google Cloud project `677560734716`. Last credential swap: 2026-05-03 (Task #38) — replaced after a redirect_uri_mismatch on the prior client; smoke-tested by hitting Google's authorize endpoint for all three scopes (`calendar.events`, `gmail.send`, `contacts.readonly`) and confirming Google returns its sign-in page (200) instead of an error page.
- To rotate creds again: (1) create/update the OAuth 2.0 Client in Google Cloud Console, (2) ensure the redirect URI above is in its allowlist, (3) update `GOOGLE_OAUTH_CLIENT_ID` + `GOOGLE_OAUTH_CLIENT_SECRET` in Secrets, (4) restart the `artifacts/api-server: API Server` workflow, (5) tap Connect once for Gmail / Calendar / Contacts from the mobile app to confirm the full consent → callback → token-store loop.

## Web-platform Quirks

`Alert.alert` on react-native-web only renders the title/message — action buttons are dropped. The mobile app uses `Platform.OS === "web"` checks with `window.confirm` / `window.alert` / `window.prompt` fallbacks for:
- Settings: Activate Pro confirm + Sign-out confirm
- Login: missing-fields / login-failed / demo-seed alerts
- Hang detail: channel picker (SMS / WhatsApp / Email / Copy)

## Channel Routing

Mobile invite send paths route through `sms:`, `mailto:`, `whatsapp://send`, or clipboard copy. The DB enum stores `[sms, email, phone, copy]` only — WhatsApp is mapped to `sms` when persisting a sent invitation.

## ICS Export

`GET /api/hangs/:id/ics` returns iCalendar text. If `scheduledAt` is null (hang created with free-form text like "Saturday 2pm"), the export defaults to tomorrow at 7pm so the calendar entry is still draggable. On web the mobile app downloads the .ics blob directly; on native it writes to cache and uses `expo-sharing`.
