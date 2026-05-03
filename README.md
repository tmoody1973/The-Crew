# The Crew

A personal CRM for adult friendships — built so the people you care about don't quietly drift away.

> Adult friendship is infrastructure. The Crew treats it that way: real hours together, calm reminders, no group-chat noise.

Built for the [Replit Buildathon](https://replit.com) (May 2026). Mobile-first (iOS/Android via Expo) with a small Node API and Postgres behind it.

**Live preview:** https://the-crew.replit.app
**Repo:** https://github.com/tmoody1973/The-Crew

---

## What it does

- **Friend profiles, not feeds.** Each person has a tier (inner 5 / sympathy 15 / affinity 50), how long since you last hung out, and a "drifting" flag when too much time has passed.
- **Plan a hang in under a minute.** Pick a few friends, a place, a time. Each person gets a private 1:1 invite — no group chats, no 11-person scheduling polls.
- **AI-written invites.** Claude generates a short, personalized note per friend you can edit before sending.
- **Recap → hours.** After the hang, log how long it ran. Hours are credited toward the [Hall thresholds](https://www.bbc.com/worklife/article/20180424-it-takes-two-hundred-hours-to-make-a-real-friend) — 50 hours to feel like friends, 90 to be friends, 200 to be close.
- **Crews.** Group your standing rotations (Sunday hoops, the dads, college guys) so attendance and host rotation stay fair.
- **Loneliness baseline.** Optional quarterly UCLA-3 check-in to spot trends without being clinical about it.
- **Bridges, Regulars, Audience.** Lightweight practices that surface who to nudge, who to make plans with, and who to share life updates with.
- **Real integrations.** Apple/Google Contacts import, Apple/Google Calendar holds, Google Places venue search, iMessage/SMS for invites.

---

## The science behind it

- **[Hall, 2019](https://journals.sagepub.com/doi/10.1177/0265407518761225)** — friendships need ~50/90/200 hours of shared time to deepen.
- **[Dunbar's layers](https://en.wikipedia.org/wiki/Dunbar%27s_number)** — we maintain ~5 inner, ~15 close, ~50 meaningful friendships at a time.
- **[U.S. Surgeon General, 2023](https://www.hhs.gov/sites/default/files/surgeon-general-social-connection-advisory.pdf)** — chronic loneliness affects mortality at the level of ~15 cigarettes/day.
- **UCLA-3 loneliness scale** — three short questions used by researchers to gauge connection.

---

## Architecture

A pnpm monorepo with two services and a shared library layer.

```
artifacts/
  mobile/         Expo + React Native app (the product)
  api-server/     Express 5 + Drizzle + Postgres REST API
  mockup-sandbox/ Vite preview server for component variants
lib/
  db/                       Drizzle schema + Postgres client
  api-spec/                 OpenAPI source of truth + Orval codegen
  api-client-react/         Generated TanStack Query hooks
  api-zod/                  Generated Zod schemas
  integrations-anthropic-ai Claude client (via Replit AI Integrations)
```

### Stack

- **Mobile:** Expo SDK, React Native, Expo Router, TanStack Query, Reanimated, expo-contacts, expo-calendar, expo-haptics
- **API:** Node 20, Express 5, Drizzle ORM, Postgres (Neon), Zod
- **AI:** Anthropic Claude (invite copy) via Replit AI Integrations proxy
- **Auth:** Email + password (signup, login, JWT session)
- **Integrations:** Google Contacts, Google Calendar (OAuth), Google Places (Text Search), Apple Contacts/Calendar (native), iMessage/SMS (deep-link)

### Data model (5 tables)

| Table | What it holds |
|---|---|
| `users` | The app user (one per account) |
| `contacts` | Friends — name, tier, locality, total Hall hours, last hang |
| `hangs` | Planned hangouts — venue, time, vibe |
| `invitations` | Per-contact invite with RSVP token + status |
| `hang_logs` | Individual hang history per attendee |

---

## Getting started

### Prerequisites

- Node **20+**
- pnpm **9+** (`corepack enable && corepack prepare pnpm@latest --activate`)
- A Postgres database (Neon, Supabase, or local — set `DATABASE_URL`)

### Install + run

```bash
git clone https://github.com/tmoody1973/The-Crew.git
cd The-Crew
pnpm install

# push the schema to your database
pnpm --filter @workspace/db push

# start the API (port 8080)
pnpm --filter @workspace/api-server dev

# in another tab, start the Expo app (port 18115)
pnpm --filter @workspace/mobile dev
```

Open the Expo dev URL on a phone with **Expo Go** installed, or press `w` to open the web preview.

### Environment variables

| Var | Where | Purpose |
|---|---|---|
| `DATABASE_URL` | api-server | Postgres connection string |
| `JWT_SECRET` | api-server | Session token signing |
| `GOOGLE_OAUTH_CLIENT_ID` | api-server | Google Calendar/Contacts OAuth |
| `GOOGLE_OAUTH_CLIENT_SECRET` | api-server | ↑ |
| `GOOGLE_OAUTH_TOKEN_ENC_KEY` | api-server | At-rest encryption for stored OAuth tokens |
| `GOOGLE_OAUTH_REDIRECT_URI` | api-server | Optional explicit override (production) |
| `GOOGLE_PLACES_API_KEY` | api-server | Venue search; falls back to Milwaukee corpus when absent |
| `ANTHROPIC_API_KEY` | api-server | Claude (auto-set in Replit via AI Integrations) |
| `EXPO_PUBLIC_DOMAIN` | mobile | Where the app should call the API (defaults to the dev/deploy domain) |
| `ENABLE_DEMO_SEED` | api-server | Set `true` to expose the demo-seed endpoint |

There is no `.env.example` checked in by design — secrets live outside the repo.

### Demo data

With `ENABLE_DEMO_SEED=true`, the demo account is seeded on signup:

- **Email:** `tarik@thecrew.app`
- **Password:** `milwaukee2026`
- **Includes:** 14 contacts across all tiers, 8 logged hang recaps, a few drifting friends, sample crews.

---

## API

The OpenAPI spec is the source of truth (`lib/api-spec/openapi.yaml`). Generated React Query hooks live in `lib/api-client-react`. Highlights:

- `POST /api/auth/signup` · `POST /api/auth/login`
- `GET /api/contacts` · `POST /api/contacts` · `PATCH /api/contacts/:id`
- `GET /api/hangs` · `POST /api/hangs` · `POST /api/hangs/:id/recap`
- `POST /api/hangs/:id/generate-invites` — Claude-personalized invites
- `GET /r/:token` — public RSVP page (HTML)
- `GET /r/:token.ics` — calendar invite download
- `GET /api/venues/search?q=&lat=&lng=` — Google Places + Milwaukee fallback

Regenerate clients after editing the spec:

```bash
pnpm --filter @workspace/api-spec codegen
```

---

## Project layout conventions

- Each artifact owns its own `package.json`, workflow, and port.
- Shared types come from generated clients; do not hand-edit `api-client-react` or `api-zod`.
- Drizzle schema in `lib/db/src/schema/crew.ts` is the canonical data model. Push with `pnpm --filter @workspace/db push`.
- The mobile app's design language: paper `#f4f1e8`, ink `#1a1d29`, terracotta `#b34a2c`, EB Garamond serif + Inter sans. Quiet, editorial, not chrome-heavy.

---

## Deployment

This project is deployed via [Replit Deployments](https://replit.com/deployments). The mobile artifact's `serve.js` doubles as a branded share/landing page when opened in a browser (with QR code to launch in Expo Go) and as the manifest server when Expo Go connects.

---

## Credits

- Built by [Tarik Moody](https://github.com/tmoody1973), Milwaukee.
- Friendship-hours framing from Jeffrey Hall (Kansas).
- Layer counts from Robin Dunbar (Oxford).
- Loneliness framing from the U.S. Surgeon General's 2023 advisory.

## License

MIT — see [LICENSE](./LICENSE) if present, otherwise treat the project as MIT-licensed source.
