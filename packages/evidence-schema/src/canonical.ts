/**
 * Deterministic JSON canonicalisation (JCS / RFC 8785 style) used as the basis
 * for signing. The goal: any independent implementation can reproduce the exact
 * same byte string from the same logical record, regardless of key order or
 * incidental whitespace. See ADR-0004.
 *
 * Supported value space (sufficient for Evidence records): null, boolean,
 * finite numbers, strings, arrays, and plain objects. `undefined`-valued object
 * properties are omitted (they are not valid JSON). Non-finite numbers are
 * rejected, because they cannot be represented and must never silently become
 * null inside signed data.
 */

export class CanonicalizationError extends Error {
  override name = "CanonicalizationError";
}

function canonicalizeNumber(n: number): string {
  if (!Number.isFinite(n)) {
    throw new CanonicalizationError(`cannot canonicalize non-finite number: ${n}`);
  }
  // Integers (the only numbers Evidence records use) serialise exactly.
  if (Number.isInteger(n)) return String(n);
  // Non-integers: JSON's shortest round-trippable form. Documented reference form.
  return JSON.stringify(n);
}

function canonicalizeString(s: string): string {
  // JSON.stringify applies the minimal, well-defined JSON string escaping.
  return JSON.stringify(s);
}

export function canonicalize(value: unknown): string {
  if (value === null) return "null";

  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number":
      return canonicalizeNumber(value);
    case "string":
      return canonicalizeString(value);
    case "object":
      break;
    default:
      throw new CanonicalizationError(`unsupported value type: ${typeof value}`);
  }

  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalize(v)).join(",")}]`;
  }

  // Plain object: sort keys by UTF-16 code unit (default string sort), drop
  // properties whose value is `undefined`.
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  const members = keys.map((k) => `${canonicalizeString(k)}:${canonicalize(obj[k])}`);
  return `{${members.join(",")}}`;
}

/** Canonical UTF-8 bytes for a value. */
export function canonicalBytes(value: unknown): Buffer {
  return Buffer.from(canonicalize(value), "utf8");
}
