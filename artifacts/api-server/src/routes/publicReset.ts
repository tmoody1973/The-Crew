import crypto from "node:crypto";
import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { passwordResetTokens, users } from "@workspace/db/schema";
import { and, eq, gt, isNull } from "drizzle-orm";
import { hashPassword } from "../lib/auth";

// Public, unauthenticated HTML page that the email link points to. Lives at
// the root of the api-server (NOT under /api) so the URL is short and
// shareable. The token is the only authn material — same model as /r/:token.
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

function pageShell(opts: { title: string; body: string }): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
<title>${escapeHtml(opts.title)}</title>
<style>
  :root { --ink:#1a1d29; --ink2:#3a3d4a; --paper:#f4f1e8; --stone:#8a8475; --terracotta:#c44b3c; }
  * { box-sizing: border-box; }
  body { font-family: Georgia, serif; background: var(--ink); color: var(--paper); margin: 0; min-height: 100vh; padding: 48px 20px; }
  .card { max-width: 480px; margin: 0 auto; background: var(--ink2); padding: 36px 28px; border-radius: 2px; }
  h1 { font-family: Georgia, serif; letter-spacing: -0.6px; font-size: 30px; margin: 0 0 8px 0; }
  p { color: var(--paper); line-height: 1.5; font-size: 15px; }
  .eyebrow { font-family: -apple-system, "Inter", sans-serif; font-size: 10px; letter-spacing: 1.8px; color: var(--terracotta); text-transform: uppercase; margin-bottom: 18px; }
  label { display: block; font-family: -apple-system, "Inter", sans-serif; font-size: 10px; letter-spacing: 1.8px; color: var(--stone); text-transform: uppercase; margin: 18px 0 6px 0; }
  input[type=password] { width: 100%; padding: 10px 0; font-size: 17px; font-family: Georgia, serif; background: transparent; color: var(--paper); border: none; border-bottom: 1px solid var(--stone); outline: none; }
  input[type=password]:focus { border-bottom-color: var(--terracotta); }
  button { display: block; width: 100%; margin-top: 28px; padding: 14px; font-family: -apple-system, "Inter", sans-serif; font-weight: 600; font-size: 11px; letter-spacing: 1.8px; background: var(--terracotta); color: var(--paper); border: none; cursor: pointer; }
  button:disabled { opacity: 0.6; cursor: default; }
  .err { color: var(--terracotta); font-style: italic; font-size: 13px; margin-top: 10px; }
  .ok { color: var(--paper); font-style: italic; font-size: 14px; margin-top: 14px; }
  a { color: var(--terracotta); }
</style>
</head>
<body>
  <div class="card">${opts.body}</div>
</body>
</html>`;
}

function invalidPage(): string {
  return pageShell({
    title: "Reset link expired",
    body: `
      <p class="eyebrow">The Crew · Password reset</p>
      <h1>This link is no longer valid.</h1>
      <p>Reset links expire after 30 minutes and can only be used once. Open the app and request a new one if you still need to change your password.</p>
    `,
  });
}

function formPage(opts: { token: string; error?: string }): string {
  const errorHtml = opts.error
    ? `<p class="err">${escapeHtml(opts.error)}</p>`
    : "";
  return pageShell({
    title: "Choose a new password",
    body: `
      <p class="eyebrow">The Crew · Password reset</p>
      <h1>Choose a new password.</h1>
      <p>Pick something at least 8 characters long. Existing reset links will stop working once you confirm.</p>
      <form method="post" action="/reset-password">
        <input type="hidden" name="token" value="${escapeHtml(opts.token)}" />
        <label for="pw">New password</label>
        <input id="pw" name="password" type="password" minlength="8" required autocomplete="new-password" />
        <label for="pw2">Confirm new password</label>
        <input id="pw2" name="confirm" type="password" minlength="8" required autocomplete="new-password" />
        ${errorHtml}
        <button type="submit">Set new password →</button>
      </form>
    `,
  });
}

function successPage(): string {
  return pageShell({
    title: "Password updated",
    body: `
      <p class="eyebrow">The Crew · Password reset</p>
      <h1>Password updated.</h1>
      <p class="ok">You can close this tab and sign in to the app with your new password.</p>
    `,
  });
}

async function findValidToken(rawToken: string) {
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const [row] = await db
    .select()
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.tokenHash, tokenHash),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, new Date()),
      ),
    );
  return row ?? null;
}

router.get("/reset-password", async (req, res) => {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  if (!token) {
    res.status(400).type("html").send(invalidPage());
    return;
  }
  const row = await findValidToken(token);
  if (!row) {
    res.status(400).type("html").send(invalidPage());
    return;
  }
  res.type("html").send(formPage({ token }));
});

router.post("/reset-password", async (req, res) => {
  const token = String(req.body?.token ?? "");
  const password = String(req.body?.password ?? "");
  const confirm = String(req.body?.confirm ?? "");
  if (!token) {
    res.status(400).type("html").send(invalidPage());
    return;
  }
  if (password.length < 8) {
    res
      .status(400)
      .type("html")
      .send(formPage({ token, error: "Password must be at least 8 characters." }));
    return;
  }
  if (password !== confirm) {
    res
      .status(400)
      .type("html")
      .send(formPage({ token, error: "Passwords don't match." }));
    return;
  }
  const row = await findValidToken(token);
  if (!row) {
    res.status(400).type("html").send(invalidPage());
    return;
  }
  // Atomic single-use claim — same pattern as the JSON endpoint.
  const [marked] = await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(passwordResetTokens.id, row.id),
        isNull(passwordResetTokens.usedAt),
      ),
    )
    .returning();
  if (!marked) {
    res.status(400).type("html").send(invalidPage());
    return;
  }
  const { salt, hash } = hashPassword(password);
  await db
    .update(users)
    .set({ passwordSalt: salt, passwordHash: hash })
    .where(eq(users.id, row.userId));
  // Invalidate other outstanding tokens for this user.
  await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(passwordResetTokens.userId, row.userId),
        isNull(passwordResetTokens.usedAt),
      ),
    );
  res.type("html").send(successPage());
});

export default router;
