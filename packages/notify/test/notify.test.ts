import { describe, it, expect } from "vitest";
import {
  NullEmailSender,
  ConsoleEmailSender,
  CapturingEmailSender,
  ResendEmailSender,
  buildInvitationEmail,
  buildRecoveryEmail,
  buildMfaEnabledEmail,
  buildPasswordChangedEmail,
  escapeHtml,
  senderFromEnv,
  activationUrl,
  recoveryUrl,
  consoleBaseUrl,
} from "../src/index.js";

describe("email adapters", () => {
  it("null adapter skips honestly (does not claim delivery)", async () => {
    const r = await new NullEmailSender().send({ to: "a@b.com", subject: "s", text: "t" });
    expect(r.status).toBe("skipped");
    expect(r.provider).toBe("null");
  });

  it("console adapter reports sent but logs only", async () => {
    const logs: string[] = [];
    const r = await new ConsoleEmailSender({ info: (m) => logs.push(m) }).send({ to: "a@b.com", subject: "s", text: "t" });
    expect(r.status).toBe("sent");
    expect(logs.length).toBe(1);
  });

  it("capturing adapter records messages for verification", async () => {
    const cap = new CapturingEmailSender();
    await cap.send({ to: "x@y.com", subject: "hi", text: "body" });
    expect(cap.sent).toHaveLength(1);
    expect(cap.last()?.to).toBe("x@y.com");
  });

  it("resend adapter posts the right request and returns the provider id", async () => {
    const calls: Array<{ url: string; init: { method: string; headers: Record<string, string>; body: string } }> = [];
    const fakeFetch = async (url: string, init: { method: string; headers: Record<string, string>; body: string }) => {
      calls.push({ url, init });
      return { ok: true, status: 200, async text() { return ""; }, async json() { return { id: "re_123" }; } };
    };
    const sender = new ResendEmailSender({ apiKey: "sk_test", from: "OFFENSOR <no-reply@offensor.com>", fetchImpl: fakeFetch });
    const r = await sender.send({ to: "u@c.com", subject: "Subject", text: "Body", html: "<p>Body</p>", tags: { kind: "invitation" } });
    expect(r.status).toBe("sent");
    expect(r.id).toBe("re_123");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://api.resend.com/emails");
    expect(calls[0]!.init.headers.authorization).toBe("Bearer sk_test");
    const body = JSON.parse(calls[0]!.init.body);
    expect(body.from).toContain("offensor.com");
    expect(body.to).toEqual(["u@c.com"]);
    expect(body.subject).toBe("Subject");
    expect(body.text).toBe("Body");
    expect(body.html).toBe("<p>Body</p>");
  });

  it("resend adapter surfaces a provider error without throwing", async () => {
    const fakeFetch = async () => ({ ok: false, status: 422, async text() { return ""; }, async json() { return { message: "domain not verified" }; } });
    const sender = new ResendEmailSender({ apiKey: "sk", from: "a@b.com", fetchImpl: fakeFetch });
    const r = await sender.send({ to: "u@c.com", subject: "s", text: "t" });
    expect(r.status).toBe("error");
    expect(r.detail).toContain("domain not verified");
  });

  it("resend adapter never logs or echoes the api key", async () => {
    const sender = new ResendEmailSender({ apiKey: "sk_secret", from: "a@b.com", fetchImpl: async () => ({ ok: false, status: 500, async text() { return ""; }, async json() { return {}; } }) });
    const r = await sender.send({ to: "u@c.com", subject: "s", text: "t" });
    expect(JSON.stringify(r)).not.toContain("sk_secret");
  });
});

describe("templates", () => {
  it("invitation email includes org, role and the activation link, in text and html", () => {
    const msg = buildInvitationEmail({ to: "new@c.com", orgName: "Acme Corp", role: "admin", activationUrl: "https://app.offensor.com/#/accept?token=abc", inviteeName: "Jordan" });
    expect(msg.subject).toContain("Acme Corp");
    expect(msg.text).toContain("admin");
    expect(msg.text).toContain("https://app.offensor.com/#/accept?token=abc");
    expect(msg.html).toContain("https://app.offensor.com/#/accept?token=abc");
    expect(msg.text).toContain("expires in 7 days");
  });

  it("recovery email includes the recovery link and the single-use/expiry notice", () => {
    const msg = buildRecoveryEmail({ to: "u@c.com", recoveryUrl: "https://app.offensor.com/#/recover?token=xyz" });
    expect(msg.text).toContain("https://app.offensor.com/#/recover?token=xyz");
    expect(msg.text).toContain("expires in 1 hour");
    expect(msg.text.toLowerCase()).toContain("clear multi-factor");
  });

  it("mfa-enabled notice names the event, offers a recovery path, and is tagged", () => {
    const msg = buildMfaEnabledEmail({ to: "u@c.com", recoveryUrl: "https://app.offensor.com/#/recover", displayName: "Sam", whenUtc: "2026-12-19T07:00:00.000Z" });
    expect(msg.subject.toLowerCase()).toContain("multi-factor");
    expect(msg.text.toLowerCase()).toContain("enabled");
    expect(msg.text).toContain("https://app.offensor.com/#/recover");
    expect(msg.html).toContain("https://app.offensor.com/#/recover");
    expect(msg.tags?.kind).toBe("mfa-enabled");
  });

  it("password-changed notice names the event, offers recovery, and is tagged", () => {
    const msg = buildPasswordChangedEmail({ to: "u@c.com", recoveryUrl: "https://app.offensor.com/#/recover", whenUtc: "2026-12-19T07:00:00.000Z" });
    expect(msg.subject.toLowerCase()).toContain("password");
    expect(msg.text.toLowerCase()).toContain("changed");
    expect(msg.text).toContain("https://app.offensor.com/#/recover");
    expect(msg.tags?.kind).toBe("password-changed");
  });

  it("security notices escape interpolated display names", () => {
    const msg = buildMfaEnabledEmail({ to: "x@y.com", recoveryUrl: "https://app/x", displayName: "<b>x</b>" });
    expect(msg.html).not.toContain("<b>x</b>");
    expect(msg.html).toContain("&lt;b&gt;");
  });

  it("escapes HTML in interpolated values to prevent injection", () => {
    const msg = buildInvitationEmail({ to: "x@y.com", orgName: '<script>alert(1)</script>', role: "admin", activationUrl: "https://app/x" });
    expect(msg.html).not.toContain("<script>alert(1)</script>");
    expect(msg.html).toContain("&lt;script&gt;");
    expect(escapeHtml("a&b<c>")).toBe("a&amp;b&lt;c&gt;");
  });
});

describe("env selection + link building", () => {
  it("defaults to the null sender when no provider is set", () => {
    const s = senderFromEnv({});
    expect(s.sender.name).toBe("null");
    expect(s.delivering).toBe(false);
  });

  it("falls back to null (not a broken resend) when resend is selected but misconfigured", () => {
    const s = senderFromEnv({ OFFENSOR_EMAIL_PROVIDER: "resend" });
    expect(s.sender.name).toBe("null");
    expect(s.delivering).toBe(false);
    expect(s.note).toContain("missing");
  });

  it("selects resend when fully configured", () => {
    const s = senderFromEnv({ OFFENSOR_EMAIL_PROVIDER: "resend", OFFENSOR_RESEND_API_KEY: "sk", OFFENSOR_EMAIL_FROM: "OFFENSOR <no-reply@offensor.com>" });
    expect(s.sender.name).toBe("resend");
    expect(s.delivering).toBe(true);
  });

  it("builds activation and recovery URLs against the configured console base", () => {
    const env = { OFFENSOR_PUBLIC_CONSOLE_URL: "https://app.offensor.com/" };
    expect(consoleBaseUrl(env)).toBe("https://app.offensor.com");
    expect(activationUrl("a b", env)).toBe("https://app.offensor.com/#/accept?token=a%20b");
    expect(recoveryUrl("tok", env)).toBe("https://app.offensor.com/#/recover?token=tok");
  });

  it("defaults the console base to localhost when unset", () => {
    expect(consoleBaseUrl({})).toBe("http://localhost:4174");
  });
});
