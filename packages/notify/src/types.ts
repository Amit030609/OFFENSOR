/**
 * Transactional email: a tiny, provider-agnostic seam.
 *
 * The rest of the platform depends only on the `EmailSender` interface, never
 * on a concrete provider. Adapters (Resend, console, null) implement it. This
 * keeps the provider a deployment choice, not a code dependency, and lets tests
 * inject a capturing sender with no network.
 */

export type EmailAddress = string;

export interface EmailMessage {
  /** Recipient address. */
  to: EmailAddress;
  /** Subject line (already localised/finalised by the caller). */
  subject: string;
  /** Plain-text body. Always required — improves deliverability and a11y. */
  text: string;
  /** Optional HTML body. */
  html?: string;
  /** Optional Reply-To. */
  replyTo?: EmailAddress;
  /** Optional provider tags/categories for analytics (best-effort). */
  tags?: Record<string, string>;
}

export type SendStatus = "sent" | "skipped" | "error";

export interface SendOutcome {
  /** sent = handed to the provider; skipped = no provider configured; error = provider rejected. */
  status: SendStatus;
  /** The adapter that handled it (e.g. "resend", "console", "null"). */
  provider: string;
  /** Provider message id when available. */
  id?: string;
  /** Non-sensitive detail (error reason, "email disabled", …). Never includes secrets. */
  detail?: string;
}

export interface EmailSender {
  /** Stable adapter name for logs/telemetry. */
  readonly name: string;
  /** Deliver one message. Never throws for an expected provider error — returns status "error". */
  send(message: EmailMessage): Promise<SendOutcome>;
}
