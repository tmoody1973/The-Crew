import { test, expect, request, type Page, type APIRequestContext } from "@playwright/test";

const APP_BASE =
  process.env.E2E_APP_BASE ??
  (process.env.REPLIT_EXPO_DEV_DOMAIN
    ? `https://${process.env.REPLIT_EXPO_DEV_DOMAIN}`
    : "http://localhost:18115");

const API_BASE = process.env.E2E_API_BASE ?? `${APP_BASE}/api`;

const TOKEN_KEY = "thecrew.session.token";

type AuthResp = { token: string; user: { id: number } };
type Hang = { id: number; scheduledAt: string | null; status: string };

async function signupAndSeed(api: APIRequestContext) {
  const suffix = Math.random().toString(36).slice(2, 10);
  const email = `set-date-ui-${Date.now()}-${suffix}@example.test`;
  const password = "test-password-12345";

  const signup = await api.post(`${API_BASE}/auth/signup`, {
    data: { name: "SetDate UI", email, password },
  });
  expect(signup.ok(), `signup failed: ${signup.status()}`).toBeTruthy();
  const { token } = (await signup.json()) as AuthResp;

  const headers = { Authorization: `Bearer ${token}` };

  const contactRes = await api.post(`${API_BASE}/contacts`, {
    headers,
    data: { name: "Picker Buddy", tier: "inner_5" },
  });
  expect(contactRes.ok()).toBeTruthy();
  const contactId = ((await contactRes.json()) as { id: number }).id;

  const makeHang = async (scheduledAt: string | null, placeName: string): Promise<Hang> => {
    const body: Record<string, unknown> = {
      contactIds: [contactId],
      placeName,
      durationMinutes: 90,
      vibe: "chill",
    };
    if (scheduledAt) body.scheduledAt = scheduledAt;
    const r = await api.post(`${API_BASE}/hangs`, { headers, data: body });
    expect(r.ok(), `create hang failed: ${r.status()}`).toBeTruthy();
    return (await r.json()) as Hang;
  };

  const hangNoDate = await makeHang(null, "Set Date Spot");
  const hangScheduled = await makeHang("2026-08-01T18:00:00.000Z", "Reschedule Spot");

  const hangCompleted = await makeHang("2026-09-01T17:00:00.000Z", "Completed Spot");
  const completePatch = await api.patch(`${API_BASE}/hangs/${hangCompleted.id}`, {
    headers,
    data: { status: "completed" },
  });
  expect(completePatch.ok()).toBeTruthy();

  const hangCancelled = await makeHang("2026-10-10T19:00:00.000Z", "Cancelled Spot");
  const cancelRes = await api.post(`${API_BASE}/hangs/${hangCancelled.id}/cancel`, {
    headers,
    data: { cancelledBy: "host" },
  });
  expect(cancelRes.ok()).toBeTruthy();

  return { token, hangNoDate, hangScheduled, hangCompleted, hangCancelled };
}

async function authenticate(page: Page, token: string) {
  // Land on the app once so localStorage is scoped to the right origin,
  // then inject the JWT under the key AppContext bootstraps from on web.
  // Reload afterwards so AppContext re-bootstraps with the token from the
  // very first mount (deterministic vs. relying on the next navigation).
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.evaluate(
    ([key, value]) => {
      window.localStorage.setItem(key, value);
    },
    [TOKEN_KEY, token] as const,
  );
  await page.reload({ waitUntil: "domcontentloaded" });
}

async function gotoHang(page: Page, hangId: number) {
  await page.goto(`/hang/${hangId}`, { waitUntil: "domcontentloaded" });
  // The screen renders inside react-native-web; testIDs become data-testid.
  await page.waitForLoadState("networkidle").catch(() => {});
}

function tid(page: Page, id: string) {
  return page.locator(`[data-testid="${id}"]`);
}

test.beforeEach(async ({ page }) => {
  // Auto-accept any native dialogs (e.g. window.confirm). Note: react-native-web
  // 0.21's `Alert.alert` is a no-op on web (see node_modules/react-native-web
  // /src/exports/Alert/index.js), so the "Time updated" copy never reaches the
  // browser. We assert on the visible UI mutations instead — which is exactly
  // what a user sees on web.
  page.on("dialog", (d) => {
    d.accept().catch(() => {});
  });
});

test.describe("Hang detail: SET DATE / RESCHEDULE control", () => {
  test("SET DATE on a hang with no scheduledAt updates header meta and reveals calendar buttons", async ({
    page,
    playwright,
  }) => {
    const api = await request.newContext({ ignoreHTTPSErrors: true });
    const { token, hangNoDate } = await signupAndSeed(api);
    await api.dispose();

    await authenticate(page, token);
    await gotoHang(page, hangNoDate.id);

    // Pre-state: header meta reads "DATE TBD", SET DATE button present,
    // RESCHEDULE / G·CAL buttons absent.
    await expect(page.getByText("DATE TBD", { exact: false })).toBeVisible();
    await expect(tid(page, "set-date-hang-btn")).toBeVisible();
    await expect(tid(page, "reschedule-hang-btn")).toHaveCount(0);
    await expect(tid(page, "push-gcal-btn")).toHaveCount(0);

    await tid(page, "set-date-hang-btn").click();
    await expect(tid(page, "datetime-picker-backdrop")).toBeVisible();

    await tid(page, "datetime-quick-1").click(); // Tomorrow
    await tid(page, "datetime-hour-19").click(); // 7pm
    await tid(page, "datetime-minute-30").click();

    await tid(page, "datetime-confirm").click();

    // Picker closes.
    await expect(tid(page, "datetime-picker-backdrop")).toBeHidden();

    // Header meta no longer reads "DATE TBD" and now shows a formatted
    // date/time line (formatDate prints e.g. "Monday, May 4 at 7:30 PM").
    await expect(page.getByText("DATE TBD", { exact: false })).toHaveCount(0);
    await expect(
      page.getByText(/\b(7:30 PM|19:30)\b/),
    ).toBeVisible();

    // Calendar push button + relabelled control appear.
    await expect(tid(page, "push-gcal-btn")).toBeVisible();
    await expect(tid(page, "reschedule-hang-btn")).toBeVisible();
    await expect(tid(page, "set-date-hang-btn")).toHaveCount(0);
  });

  test("RESCHEDULE on a hang that already has a scheduledAt picks a new time", async ({ page }) => {
    const api = await request.newContext({ ignoreHTTPSErrors: true });
    const { token, hangScheduled } = await signupAndSeed(api);
    await api.dispose();

    await authenticate(page, token);
    await gotoHang(page, hangScheduled.id);

    await expect(page.getByText("DATE TBD", { exact: false })).toHaveCount(0);
    await expect(tid(page, "reschedule-hang-btn")).toBeVisible();
    await expect(tid(page, "push-gcal-btn")).toBeVisible();
    await expect(tid(page, "set-date-hang-btn")).toHaveCount(0);

    // Capture pre-reschedule meta so we can assert it changed afterwards.
    // PrintHeader renders the meta line; grab it by the action-row sibling.
    const oldMeta = await page.locator("text=/.*·.*m.*·.*/").first().textContent();

    await tid(page, "reschedule-hang-btn").click();
    await expect(tid(page, "datetime-picker-backdrop")).toBeVisible();

    await tid(page, "datetime-quick-7").click(); // +1 wk
    await tid(page, "datetime-hour-20").click();
    await tid(page, "datetime-minute-15").click();
    await tid(page, "datetime-confirm").click();

    await expect(tid(page, "datetime-picker-backdrop")).toBeHidden();

    // Header meta still has a real date (not "DATE TBD") and is different from before.
    await expect(page.getByText("DATE TBD", { exact: false })).toHaveCount(0);
    await expect.poll(async () => {
      return page.locator("text=/.*·.*m.*·.*/").first().textContent();
    }, { timeout: 10_000 }).not.toEqual(oldMeta);

    await expect(tid(page, "reschedule-hang-btn")).toBeVisible();
    await expect(tid(page, "push-gcal-btn")).toBeVisible();
  });

  test("control is hidden for completed hangs (whole action row gated by !isCompleted)", async ({
    page,
  }) => {
    const api = await request.newContext({ ignoreHTTPSErrors: true });
    const { token, hangCompleted } = await signupAndSeed(api);
    await api.dispose();

    await authenticate(page, token);
    await gotoHang(page, hangCompleted.id);

    // Page rendered (the place name appears in both the stack header heading
    // and the body card; either is fine — assert on the heading).
    await expect(page.getByRole("heading", { name: "Completed Spot" })).toBeVisible();

    await expect(tid(page, "set-date-hang-btn")).toHaveCount(0);
    await expect(tid(page, "reschedule-hang-btn")).toHaveCount(0);
    // Whole action row hidden — even cancel button is gone.
    await expect(tid(page, "cancel-hang-btn")).toHaveCount(0);
  });

  test("control is hidden for cancelled hangs (button wrapped in !isCancelled)", async ({ page }) => {
    const api = await request.newContext({ ignoreHTTPSErrors: true });
    const { token, hangCancelled } = await signupAndSeed(api);
    await api.dispose();

    await authenticate(page, token);
    await gotoHang(page, hangCancelled.id);

    await expect(tid(page, "cancel-banner")).toBeVisible();

    await expect(tid(page, "set-date-hang-btn")).toHaveCount(0);
    await expect(tid(page, "reschedule-hang-btn")).toHaveCount(0);
  });
});
