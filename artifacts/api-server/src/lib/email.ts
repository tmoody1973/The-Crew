import { logger } from "./logger";

// Transactional email sender. We picked Resend because it has the simplest
// HTTPS API (no SDK required), generous free tier, and clean DKIM/SPF setup.
//
// Behaviour:
//  - If RESEND_API_KEY + EMAIL_FROM are present, send via Resend.
//  - In development, if either is missing, log the rendered email to stdout
//    so the forgot-password flow remains testable without a third-party
//    account. The link is also returned to the caller for use in tests.
//  - In production, missing config throws — we don't want to silently
//    swallow a password-reset send.

interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailSendResult {
  delivered: boolean;
  // True when we logged instead of sending — only happens in dev w/o config.
  loggedOnly: boolean;
  providerId?: string;
}

function isProd(): boolean {
  return process.env.NODE_ENV === "production";
}

export async function sendEmail(opts: SendEmailOptions): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;

  if (!apiKey || !from) {
    if (isProd()) {
      throw new Error(
        "RESEND_API_KEY and EMAIL_FROM must be configured in production to send transactional email.",
      );
    }
    logger.warn(
      { to: opts.to, subject: opts.subject },
      "Email not configured (RESEND_API_KEY/EMAIL_FROM missing); logging email body instead",
    );
    logger.info({ to: opts.to, subject: opts.subject, text: opts.text }, "📧 (dev) email body");
    return { delivered: false, loggedOnly: true };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    logger.error({ status: res.status, body }, "Resend send failed");
    throw new Error(`Resend send failed: ${res.status}`);
  }

  const data = (await res.json().catch(() => ({}))) as { id?: string };
  return { delivered: true, loggedOnly: false, providerId: data.id };
}

// Build the public reset URL the user clicks in the email.
// Falls back to REPLIT_DEV_DOMAIN so dev works without extra config.
export function passwordResetUrl(rawToken: string): string {
  const explicit = process.env.PASSWORD_RESET_BASE_URL;
  let base = explicit;
  if (!base) {
    const dev = process.env.REPLIT_DEV_DOMAIN;
    if (dev) base = `https://${dev}`;
  }
  if (!base) {
    if (isProd()) {
      throw new Error("PASSWORD_RESET_BASE_URL must be set in production");
    }
    base = "http://localhost";
  }
  const trimmed = base.replace(/\/$/, "");
  return `${trimmed}/reset-password?token=${encodeURIComponent(rawToken)}`;
}

export function renderPasswordResetEmail(opts: {
  name: string;
  resetUrl: string;
  ttlMinutes: number;
}): { subject: string; html: string; text: string } {
  const { name, resetUrl, ttlMinutes } = opts;
  const safeName = name.trim() || "there";
  const subject = "Reset your Crew password";
  const text = [
    `Hi ${safeName},`,
    ``,
    `Someone (hopefully you) asked to reset the password on your Crew account.`,
    `Open this link within the next ${ttlMinutes} minutes to choose a new one:`,
    ``,
    resetUrl,
    ``,
    `If you didn't request this, you can ignore this email — your password won't change.`,
    ``,
    `— The Crew`,
  ].join("\n");
  const html = `<!doctype html>
<html><body style="font-family:Georgia,serif;background:#f4f1e8;color:#1a1d29;padding:32px;">
  <div style="max-width:520px;margin:0 auto;background:#fff;padding:32px;border:1px solid #e3dfd4;">
    <h1 style="font-size:22px;margin:0 0 16px 0;">Reset your password</h1>
    <p>Hi ${escapeHtml(safeName)},</p>
    <p>Someone (hopefully you) asked to reset the password on your Crew account. The link below works once and expires in <strong>${ttlMinutes} minutes</strong>.</p>
    <p style="margin:28px 0;">
      <a href="${escapeHtml(resetUrl)}" style="background:#c44b3c;color:#fff;text-decoration:none;padding:12px 18px;display:inline-block;font-family:Inter,Arial,sans-serif;font-weight:600;letter-spacing:0.04em;">Choose a new password →</a>
    </p>
    <p style="font-size:13px;color:#6b6553;">Or copy this link into your browser:<br/><span style="word-break:break-all;">${escapeHtml(resetUrl)}</span></p>
    <hr style="border:none;border-top:1px solid #e3dfd4;margin:24px 0;" />
    <p style="font-size:13px;color:#6b6553;">If you didn't request this, you can ignore this email — your password won't change.</p>
  </div>
</body></html>`;
  return { subject, html, text };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
