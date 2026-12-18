import type { EmailMessage, EmailSender, SendOutcome } from "./types.js";

/**
 * Null adapter: the honest default when no provider is configured. It does NOT
 * pretend to send — it returns "skipped" so callers keep their in-app / CLI
 * fallback (showing the activation or recovery link) and nothing silently
 * vanishes. The platform runs fully without email configured.
 */
export class NullEmailSender implements EmailSender {
  readonly name = "null";
  async send(_message: EmailMessage): Promise<SendOutcome> {
    return { status: "skipped", provider: "null", detail: "email provider not configured" };
  }
}

export interface ConsoleLogger {
  info(msg: string, meta?: Record<string, unknown>): void;
}

/**
 * Console adapter: writes the message to a logger instead of sending it. For
 * local development and preview only — it reveals the body (including links) in
 * logs, which is fine in dev but must never be the production provider.
 */
export class ConsoleEmailSender implements EmailSender {
  readonly name = "console";
  constructor(private readonly logger: ConsoleLogger = { info: (m, meta) => console.log(m, meta ?? "") }) {}
  async send(message: EmailMessage): Promise<SendOutcome> {
    this.logger.info("[email:console] would send", {
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
    return { status: "sent", provider: "console", id: "console", detail: "logged, not delivered" };
  }
}

/**
 * Capturing adapter: records messages in memory. For tests and for a
 * local end-to-end verification harness. Never used in production.
 */
export class CapturingEmailSender implements EmailSender {
  readonly name = "capturing";
  readonly sent: EmailMessage[] = [];
  async send(message: EmailMessage): Promise<SendOutcome> {
    this.sent.push(message);
    return { status: "sent", provider: "capturing", id: `cap-${this.sent.length}` };
  }
  last(): EmailMessage | undefined {
    return this.sent[this.sent.length - 1];
  }
  clear(): void {
    this.sent.length = 0;
  }
}

type FetchLike = (input: string, init: {
  method: string;
  headers: Record<string, string>;
  body: string;
}) => Promise<{ ok: boolean; status: number; text(): Promise<string>; json(): Promise<unknown> }>;

export interface ResendConfig {
  apiKey: string;
  /** Verified sender, e.g. "OFFENSOR <no-reply@offensor.com>". */
  from: string;
  /** Override the endpoint (tests). Defaults to Resend's public API. */
  endpoint?: string;
  /** Injectable fetch for tests; defaults to global fetch. */
  fetchImpl?: FetchLike;
}

/**
 * Resend adapter: delivers over Resend's HTTPS API (no SDK dependency). Chosen
 * as the production default; swapping providers is a new adapter behind the
 * same interface. The API key is read from configuration, never logged.
 */
export class ResendEmailSender implements EmailSender {
  readonly name = "resend";
  private readonly endpoint: string;
  private readonly fetchImpl: FetchLike;
  constructor(private readonly cfg: ResendConfig) {
    this.endpoint = cfg.endpoint ?? "https://api.resend.com/emails";
    this.fetchImpl = cfg.fetchImpl ?? (globalThis.fetch as unknown as FetchLike);
    if (!cfg.apiKey) throw new Error("ResendEmailSender requires an apiKey");
    if (!cfg.from) throw new Error("ResendEmailSender requires a from address");
  }
  async send(message: EmailMessage): Promise<SendOutcome> {
    const payload: Record<string, unknown> = {
      from: this.cfg.from,
      to: [message.to],
      subject: message.subject,
      text: message.text,
    };
    if (message.html) payload.html = message.html;
    if (message.replyTo) payload.reply_to = message.replyTo;
    if (message.tags) payload.tags = Object.entries(message.tags).map(([name, value]) => ({ name, value }));

    try {
      const res = await this.fetchImpl(this.endpoint, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.cfg.apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        // Read a short, non-sensitive reason; do not echo request contents.
        let reason = `HTTP ${res.status}`;
        try {
          const body = (await res.json()) as { message?: string; name?: string };
          if (body?.message) reason = `${res.status}: ${body.message}`;
          else if (body?.name) reason = `${res.status}: ${body.name}`;
        } catch {
          /* ignore body parse errors */
        }
        return { status: "error", provider: "resend", detail: reason };
      }
      const body = (await res.json()) as { id?: string };
      return { status: "sent", provider: "resend", ...(body?.id ? { id: body.id } : {}) };
    } catch (e) {
      return { status: "error", provider: "resend", detail: e instanceof Error ? e.message : "network error" };
    }
  }
}
