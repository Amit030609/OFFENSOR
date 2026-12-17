/**
 * Website lead intake — the real backend behind the public contact/demo form.
 *
 * This is deliberately small and self-contained: validate strictly, apply a
 * lightweight in-memory rate limit, and persist one row via the owner role
 * (withAdmin) because a lead has no tenant to scope to (see migration 0016).
 * No secrets are stored; the submitter IP is only ever a one-way hash.
 */
import { ValidationError } from "@offensor/platform-core";
import { withAdmin } from "@offensor/data";

/** Known interest areas; the form offers these, but the field is optional. */
export const LEAD_INTERESTS = [
  "platform",
  "proof",
  "engine",
  "arena",
  "forecast",
  "compliance",
  "trust",
  "elite",
  "sovereign",
  "labs",
  "partners",
  "darkwatch",
  "command",
  // Outcome-oriented interests, mirroring the website's solution slugs.
  "continuous-validation",
  "provable-compliance",
  "exposure-management",
  "offensive-assessment",
  "unified-command",
  "ai-security",
  "partnership",
  "other",
] as const;
export type LeadInterest = (typeof LEAD_INTERESTS)[number];

export interface LeadInput {
  name: string;
  email: string;
  company?: string;
  role?: string;
  interest?: string;
  message?: string;
  consent: boolean;
}

export interface LeadMeta {
  remoteHash?: string | null;
  userAgent?: string | null;
}

export interface RecordedLead {
  id: string;
  createdAt: string;
}

// Pragmatic email shape check — not RFC-perfect, but rejects obvious invalids.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function clean(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** Validate a raw request body into a LeadInput, throwing ValidationError. */
export function parseLead(body: unknown): LeadInput {
  if (typeof body !== "object" || body === null) {
    throw new ValidationError("expected a JSON object");
  }
  const b = body as Record<string, unknown>;

  const name = clean(b["name"], 120);
  if (name.length < 2) throw new ValidationError("'name' is required");

  const email = clean(b["email"], 160);
  if (!EMAIL_RE.test(email)) throw new ValidationError("a valid 'email' is required");

  const consent = b["consent"] === true;
  if (!consent) throw new ValidationError("'consent' to be contacted is required");

  const interestRaw = clean(b["interest"], 40);
  const interest =
    interestRaw && (LEAD_INTERESTS as readonly string[]).includes(interestRaw) ? interestRaw : "";

  const input: LeadInput = { name, email, consent };
  const company = clean(b["company"], 160);
  if (company) input.company = company;
  const role = clean(b["role"], 120);
  if (role) input.role = role;
  if (interest) input.interest = interest;
  const message = clean(b["message"], 4000);
  if (message) input.message = message;
  return input;
}

// ---- In-memory rate limiter (per remote hash, sliding window) --------------
const WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_IN_WINDOW = 5;
const hits = new Map<string, number[]>();

/** Returns true if the caller is within the allowed rate, false if throttled. */
export function allowLead(key: string, now: number = Date.now()): boolean {
  if (!key) return true; // no key (e.g. tests) — don't throttle
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_IN_WINDOW) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

/** Test/maintenance hook to clear the limiter. */
export function resetLeadLimiter(): void {
  hits.clear();
}

let counter = 0;
function leadId(): string {
  // ULID-like monotonic-ish id without extra deps: time + counter + random.
  const t = Date.now().toString(36);
  const c = (counter = (counter + 1) % 0xffff).toString(36).padStart(3, "0");
  const r = Math.floor(Math.random() * 0xffffff).toString(36);
  return `lead_${t}${c}${r}`;
}

/** Persist a validated lead via the owner role (no tenant context). */
export async function recordLead(input: LeadInput, meta: LeadMeta = {}): Promise<RecordedLead> {
  const id = leadId();
  const row = await withAdmin((db) =>
    db.one<{ id: string; created_at: string }>(
      `INSERT INTO website_leads
         (id, name, work_email, company, role_title, interest, message, consent, source, remote_hash, user_agent)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING id, created_at`,
      [
        id,
        input.name,
        input.email,
        input.company ?? null,
        input.role ?? null,
        input.interest ?? null,
        input.message ?? null,
        input.consent,
        "website",
        meta.remoteHash ?? null,
        meta.userAgent ?? null,
      ],
    ),
  );
  return { id: row.id, createdAt: String(row.created_at) };
}
