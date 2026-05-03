# E2E tests

Playwright UI tests against the running mobile (Expo web) artifact.

## Prereqs

- `artifacts/api-server` and `artifacts/mobile` workflows running.
- `pnpm install` at the repo root has installed `@playwright/test`.
- One-time browser install: `pnpm --filter @workspace/e2e exec playwright install chromium`.

## Run

```sh
pnpm --filter @workspace/e2e test
```

Override the targets if needed:

```sh
E2E_APP_BASE=https://<expo-domain> E2E_API_BASE=https://<expo-domain>/api \
  pnpm --filter @workspace/e2e test
```

## Specs

- `specs/hangSetDateReschedule.spec.ts` — hang-detail SET DATE /
  RESCHEDULE control (task #34). Covers:
  - SET DATE on a hang with no `scheduledAt` (header meta flips off
    "DATE TBD", G·CAL + RESCHEDULE buttons appear).
  - RESCHEDULE on an already-scheduled hang (header meta changes,
    G·CAL + RESCHEDULE remain).
  - Control hidden for `completed` hangs (whole action row gated).
  - Control hidden for `cancelled` hangs (cancel-banner shown).

Note: the in-app "Time updated" confirmation is fired via
`Alert.alert`, which is a no-op on react-native-web 0.21
(`node_modules/react-native-web/src/exports/Alert/index.js`). The spec
intentionally does not assert on that string and instead asserts on
the visible UI mutations users actually see on web.

The A·CAL (Apple Calendar) button is gated by `Platform.OS === "ios"`
and is therefore intentionally not asserted in this web-targeted spec
— the G·CAL button is the web-visible side of the same calendar row.
