import type { EmailSender } from "./types.js";
import { NullEmailSender, ConsoleEmailSender, ResendEmailSender } from "./senders.js";

/**
 * Environment-driven selection of the email adapter and link base.
 *
 * OFFENSOR_EMAIL_PROVIDER = none (default) | console | resend
 * OFFENSOR_EMAIL_FROM     = "OFFENSOR <no-reply@offensor.com>"  (resend)
 * OFFENSOR_RESEND_API_KEY = <secret>                             (resend)
 * OFFENSOR_PUBLIC_CONSOLE_URL = https://app.offensor.com         (link base)
 *
 * When the provider is unset or misconfigured, this returns the Null adapter:
 * the platform runs, and callers fall back to showing the link in-app / via the
 * operator CLI. Nothing silently claims to have sent an email.
 */

export interface EmailEnv {
  OFFENSOR_EMAIL_PROVIDER?: string;
  OFFENSOR_EMAIL_FROM?: string;
  OFFENSOR_RESEND_API_KEY?: string;
  OFFENSOR_PUBLIC_CONSOLE_URL?: string;
}

export interface SenderSelection {
  sender: EmailSender;
  /** True when a real delivering provider is configured (not null/console). */
  delivering: boolean;
  /** Human-readable note for operators/logs. */
  note: string;
}

export function senderFromEnv(env: EmailEnv = process.env): SenderSelection {
  const provider = (env.OFFENSOR_EMAIL_PROVIDER ?? "none").trim().toLowerCase();
  if (provider === "resend") {
    const apiKey = env.OFFENSOR_RESEND_API_KEY?.trim();
    const from = env.OFFENSOR_EMAIL_FROM?.trim();
    if (!apiKey || !from) {
      return {
        sender: new NullEmailSender(),
        delivering: false,
        note: "OFFENSOR_EMAIL_PROVIDER=resend but OFFENSOR_RESEND_API_KEY and/or OFFENSOR_EMAIL_FROM are missing; email disabled.",
      };
    }
    return { sender: new ResendEmailSender({ apiKey, from }), delivering: true, note: "Resend email provider configured." };
  }
  if (provider === "console") {
    return { sender: new ConsoleEmailSender(), delivering: false, note: "Console email adapter (logs only; dev)." };
  }
  return { sender: new NullEmailSender(), delivering: false, note: "Email provider not configured (OFFENSOR_EMAIL_PROVIDER unset); email disabled." };
}

/** The public base URL of the customer console, for building links in emails. */
export function consoleBaseUrl(env: EmailEnv = process.env): string {
  const raw = env.OFFENSOR_PUBLIC_CONSOLE_URL?.trim();
  const base = raw && raw.length > 0 ? raw : "http://localhost:4174";
  return base.replace(/\/+$/, "");
}

/** Activation link for an invitation token. */
export function activationUrl(token: string, env: EmailEnv = process.env): string {
  return `${consoleBaseUrl(env)}/#/accept?token=${encodeURIComponent(token)}`;
}

/** Recovery link for a recovery token. */
export function recoveryUrl(token: string, env: EmailEnv = process.env): string {
  return `${consoleBaseUrl(env)}/#/recover?token=${encodeURIComponent(token)}`;
}
