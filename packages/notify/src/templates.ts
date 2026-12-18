import type { EmailMessage } from "./types.js";

/** Minimal HTML escape for interpolated, possibly-attacker-influenced values. */
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const BRAND = "OFFENSOR";

/** A simple, deliverability-friendly HTML shell. Inline styles only (email clients strip <style>). */
function layout(opts: { heading: string; bodyHtml: string; ctaLabel: string; ctaUrl: string; footer: string }): string {
  const url = escapeHtml(opts.ctaUrl);
  return `<!doctype html>
<html>
  <body style="margin:0;background:#f4f4f2;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#15150f;">
    <div style="max-width:560px;margin:0 auto;padding:32px 24px;">
      <div style="font-weight:700;font-size:18px;letter-spacing:0.02em;margin-bottom:24px;">${BRAND}</div>
      <div style="background:#ffffff;border:1px solid #e6e6e1;border-radius:12px;padding:28px;">
        <h1 style="font-size:20px;margin:0 0 12px;">${escapeHtml(opts.heading)}</h1>
        <div style="font-size:15px;line-height:1.55;color:#33332b;">${opts.bodyHtml}</div>
        <div style="margin:24px 0 8px;">
          <a href="${url}" style="display:inline-block;background:#e5451f;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:8px;">${escapeHtml(opts.ctaLabel)}</a>
        </div>
        <div style="font-size:13px;color:#6b6b61;margin-top:16px;">
          If the button does not work, copy and paste this link into your browser:<br/>
          <span style="word-break:break-all;color:#33332b;">${url}</span>
        </div>
      </div>
      <div style="font-size:12px;color:#8a8a80;margin-top:20px;line-height:1.5;">${escapeHtml(opts.footer)}</div>
    </div>
  </body>
</html>`;
}

export interface InvitationEmailInput {
  to: string;
  orgName: string;
  role: string;
  activationUrl: string;
  inviteeName?: string;
}

/** Email inviting a new customer to activate their account. */
export function buildInvitationEmail(input: InvitationEmailInput): EmailMessage {
  const greeting = input.inviteeName ? `Hi ${input.inviteeName},` : "Hello,";
  const subject = `You're invited to ${input.orgName} on ${BRAND}`;
  const text = [
    greeting,
    "",
    `You have been invited to join ${input.orgName} on ${BRAND} as ${input.role}.`,
    "",
    "Activate your account and set your own password here:",
    input.activationUrl,
    "",
    "This link is single-use and expires in 7 days. If you were not expecting this invitation, you can ignore this email.",
    "",
    `— The ${BRAND} team`,
  ].join("\n");
  const bodyHtml = [
    `<p>${escapeHtml(greeting)}</p>`,
    `<p>You have been invited to join <strong>${escapeHtml(input.orgName)}</strong> on ${BRAND} as <strong>${escapeHtml(input.role)}</strong>.</p>`,
    `<p>Activate your account and set your own password:</p>`,
  ].join("");
  const html = layout({
    heading: "Activate your account",
    bodyHtml,
    ctaLabel: "Activate account",
    ctaUrl: input.activationUrl,
    footer: "This link is single-use and expires in 7 days. If you were not expecting this invitation, you can safely ignore this email.",
  });
  return { to: input.to, subject, text, html, tags: { kind: "invitation" } };
}

export interface RecoveryEmailInput {
  to: string;
  recoveryUrl: string;
  displayName?: string;
}

/** Email for customer password recovery. */
export function buildRecoveryEmail(input: RecoveryEmailInput): EmailMessage {
  const greeting = input.displayName ? `Hi ${input.displayName},` : "Hello,";
  const subject = `Reset your ${BRAND} password`;
  const text = [
    greeting,
    "",
    `We received a request to reset the password for your ${BRAND} account.`,
    "",
    "Set a new password here:",
    input.recoveryUrl,
    "",
    "This link can be used once and expires in 1 hour. Using it will also clear multi-factor authentication and sign out existing sessions.",
    "",
    "If you did not request this, you can ignore this email and your password will stay unchanged.",
    "",
    `— The ${BRAND} team`,
  ].join("\n");
  const bodyHtml = [
    `<p>${escapeHtml(greeting)}</p>`,
    `<p>We received a request to reset the password for your ${BRAND} account.</p>`,
    `<p>Set a new password:</p>`,
  ].join("");
  const html = layout({
    heading: "Reset your password",
    bodyHtml,
    ctaLabel: "Reset password",
    ctaUrl: input.recoveryUrl,
    footer: "This link can be used once and expires in 1 hour. Using it clears MFA and signs out existing sessions. If you did not request this, you can ignore this email.",
  });
  return { to: input.to, subject, text, html, tags: { kind: "recovery" } };
}
