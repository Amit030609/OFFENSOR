import { describe, it, expect } from "vitest";
import { canonicalize, canonicalBytes, CanonicalizationError } from "../src/canonical.js";

describe("canonicalize", () => {
  it("sorts object keys deterministically regardless of insertion order", () => {
    const a = canonicalize({ b: 1, a: 2, c: 3 });
    const b = canonicalize({ c: 3, a: 2, b: 1 });
    expect(a).toBe('{"a":2,"b":1,"c":3}');
    expect(a).toBe(b);
  });

  it("omits undefined-valued properties but keeps null", () => {
    expect(canonicalize({ a: undefined, b: null, c: 1 })).toBe('{"b":null,"c":1}');
  });

  it("preserves array order", () => {
    expect(canonicalize([3, 1, 2])).toBe("[3,1,2]");
  });

  it("handles nested structures", () => {
    expect(canonicalize({ z: [{ y: 1, x: 2 }], a: "s" })).toBe('{"a":"s","z":[{"x":2,"y":1}]}');
  });

  it("escapes strings as JSON", () => {
    expect(canonicalize('a"b\\c')).toBe('"a\\"b\\\\c"');
  });

  it("serialises integers exactly", () => {
    expect(canonicalize(0)).toBe("0");
    expect(canonicalize(-42)).toBe("-42");
    expect(canonicalize(1000)).toBe("1000");
  });

  it("rejects non-finite numbers rather than emitting null", () => {
    expect(() => canonicalize(Number.NaN)).toThrow(CanonicalizationError);
    expect(() => canonicalize(Number.POSITIVE_INFINITY)).toThrow(CanonicalizationError);
  });

  it("is byte-stable via canonicalBytes", () => {
    const bytes = canonicalBytes({ a: 1, b: "x" });
    expect(bytes).toBeInstanceOf(Buffer);
    expect(bytes.toString("utf8")).toBe('{"a":1,"b":"x"}');
  });
});
