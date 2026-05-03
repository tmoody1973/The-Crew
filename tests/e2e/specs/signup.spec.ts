import { test, expect, type Page } from "@playwright/test";

const TABS_PATH_FRAGMENT = "/(tabs)";

function tid(page: Page, id: string) {
  return page.locator(`[data-testid="${id}"]`);
}

function uniqueEmail(prefix: string) {
  const suffix = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${suffix}@example.test`;
}

async function gotoSignup(page: Page) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => {});

  // The login screen opens on a "landing" view. Tap CREATE ACCOUNT to
  // enter the signup flow, which begins with a few onboarding cards
  // (each advanced via the "signup-next" button) before landing on the
  // actual form (which exposes the "signup-name" field).
  const createBtn = tid(page, "login-create-account").first();
  await expect(createBtn).toBeVisible();
  await createBtn.click();

  // Click NEXT until the form appears, with a sane upper bound so a
  // missing button can't loop forever. Wait for either control to be
  // present between clicks so React has a chance to swap views.
  for (let i = 0; i < 10; i++) {
    await page
      .locator('[data-testid="signup-name"], [data-testid="signup-next"]')
      .first()
      .waitFor({ state: "visible", timeout: 10_000 });
    if ((await tid(page, "signup-name").count()) > 0) break;
    await tid(page, "signup-next").first().click();
  }

  await expect(tid(page, "signup-name")).toBeVisible();
}

test.describe("Signup form", () => {
  test("happy path: filling all fields and submitting lands the user in the tabs route", async ({
    page,
  }) => {
    await gotoSignup(page);

    const email = uniqueEmail("signup-ui");
    const password = "test-password-12345";

    await tid(page, "signup-name").fill("Signup UI");
    await tid(page, "signup-email").fill(email);
    await tid(page, "signup-password").fill(password);
    await tid(page, "signup-confirm").fill(password);
    await tid(page, "signup-terms").click();
    await tid(page, "signup-submit").click();

    // Expo Router rewrites "/(tabs)" → "/" on web, so don't assert on the
    // raw URL fragment. Instead, prove that the signup screen is gone
    // (the submit button and its CTA copy are no longer in the DOM) and
    // that the app navigated away from the /login route.
    await expect(tid(page, "signup-submit")).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByText("CREATE MY CREW", { exact: false })).toHaveCount(0);
    expect(page.url()).not.toContain("/login");
  });

  test("empty submit shows the inline validation errors", async ({ page }) => {
    await gotoSignup(page);

    await tid(page, "signup-submit").click();

    await expect(page.getByText("What should we call you?")).toBeVisible();
    await expect(page.getByText("Email is required.")).toBeVisible();
    await expect(page.getByText("Choose a password.")).toBeVisible();
    expect(page.url()).not.toContain(TABS_PATH_FRAGMENT);
  });

  test("mismatched confirm password shows the dont-match error and stays on signup", async ({
    page,
  }) => {
    await gotoSignup(page);

    await tid(page, "signup-name").fill("Mismatch UI");
    await tid(page, "signup-email").fill(uniqueEmail("signup-mismatch"));
    await tid(page, "signup-password").fill("test-password-12345");
    await tid(page, "signup-confirm").fill("different-password-9999");
    await tid(page, "signup-terms").click();
    await tid(page, "signup-submit").click();

    await expect(page.getByText("Passwords don't match.")).toBeVisible();
    expect(page.url()).not.toContain(TABS_PATH_FRAGMENT);
    await expect(tid(page, "signup-submit")).toBeVisible();
  });
});
