/**
 * Structured redaction for logs and metrics.
 *
 * Nothing sensitive may ever reach a log sink. Redaction is **key-based first**
 * (any field whose NAME looks like a secret or direct identifier is replaced
 * wholesale) and **value-aware second** (email addresses and long opaque tokens
 * are masked wherever they appear, even under an innocuous key). It is
 * conservative by design: when in doubt, redact.
 *
 * This is defence in depth, not a licence to log sensitive data — callers should
 * still avoid putting secrets in log fields. But a single missed field must not
 * become a breach, so the logger runs every payload through here.
 */

export const REDACTED = "[REDACTED]";

/** Field names (case-insensitive substring match) whose values are always removed. */
const SENSITIVE_KEY_PATTERNS: RegExp[] = [
  /pass(word|wd|phrase)?/i,
  /secret/i,
  /token/i,
  /\bauth(orization|orisation)?\b/i,
  /bearer/i,
  /api[-_]?key/i,
  /\bkey\b/i,
  /signing/i,
  /private/i,
  /credential/i,
  /\bcred\b/i,
  /session/i,
  /cookie/i,
  /\bpin\b/i,
  /\bssn\b/i,
  /salt/i,
  /\bhash\b/i,
];

const EMAIL_RE = /\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*(@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g;
/** A long unbroken run of token-ish characters — likely a key, JWT, or handle. */
const LONG_TOKEN_RE = /\b[A-Za-z0-9._\-+/=]{40,}\b/g;

export interface RedactOptions {
  /** Max object/array nesting before truncation. Default 6. */
  maxDepth?: number;
  /** Max array/object entries kept per level. Default 100. */
  maxEntries?: number;
  /** Max length of any emitted string before truncation. Default 2000. */
  maxStringLength?: number;
}

function keyIsSensitive(key: string): boolean {
  return SENSITIVE_KEY_PATTERNS.some((re) => re.test(key));
}

/** Mask sensitive substrings inside a string value (emails, long tokens). */
export function maskString(value: string): string {
  return value
    .replace(EMAIL_RE, (_m, first: string, domain: string) => `${first}***${domain}`)
    .replace(LONG_TOKEN_RE, (m) => `${m.slice(0, 4)}…[REDACTED:${m.length}]`);
}

/**
 * Return a deep copy of `value` with sensitive content removed. Pure — never
 * mutates its input. Safe against cycles, deep nesting and oversized payloads.
 */
export function redact(value: unknown, opts: RedactOptions = {}): unknown {
  const maxDepth = opts.maxDepth ?? 6;
  const maxEntries = opts.maxEntries ?? 100;
  const maxStringLength = opts.maxStringLength ?? 2000;
  const seen = new WeakSet<object>();

  function walk(v: unknown, depth: number): unknown {
    if (v === null || v === undefined) return v;
    const t = typeof v;
    if (t === "string") {
      const s = maskString(v as string);
      return s.length > maxStringLength ? `${s.slice(0, maxStringLength)}…[truncated]` : s;
    }
    if (t === "number" || t === "boolean" || t === "bigint") return v;
    if (t === "function" || t === "symbol") return `[${t}]`;
    if (v instanceof Date) return v.toISOString();
    if (v instanceof Error) {
      return { name: v.name, message: maskString(v.message) };
    }
    if (depth >= maxDepth) return "[Object: max depth]";
    if (typeof v === "object") {
      if (seen.has(v as object)) return "[Circular]";
      seen.add(v as object);
      if (Array.isArray(v)) {
        const out = v.slice(0, maxEntries).map((item) => walk(item, depth + 1));
        if (v.length > maxEntries) out.push(`[+${v.length - maxEntries} more]`);
        return out;
      }
      const out: Record<string, unknown> = {};
      let count = 0;
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        if (count >= maxEntries) { out["…"] = "[more entries omitted]"; break; }
        out[k] = keyIsSensitive(k) ? REDACTED : walk(val, depth + 1);
        count++;
      }
      return out;
    }
    return String(v);
  }

  return walk(value, 0);
}

/** True if a key name would be redacted — exported for tests and callers. */
export function isSensitiveKey(key: string): boolean {
  return keyIsSensitive(key);
}
