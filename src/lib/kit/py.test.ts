import { describe, expect, test } from "bun:test";
import { datetimeFromIso, iso, pySum, repr, seededChoice, splitlines } from "./py";

describe("Python's behaviour, where the document depends on it", () => {
  test("random.Random(seed).choice: the values CPython 3.12 gives for these seeds", async () => {
    // python -c 'import random; print([random.Random(s).choice(("A","B")) for s in SEEDS])'
    const seeds = ["20261003-w-sets-hybrid-1-10", "a", "x-y", "20261003-w-points-relative-12-15"];
    const got = await Promise.all(seeds.map((s) => seededChoice(s, ["A", "B"])));
    expect(got).toEqual(["A", "B", "A", "A"]);
  });
  test("sum() of floats: compensated, the values CPython 3.12 gives", () => {
    // python3.12 -c "print(repr(sum([0.1]*10)), repr(sum([1e100, 1.0, -1e100])))" prints 1.0 1.0; a plain loop, 0.9999999999999999 0.0
    expect(pySum(Array(10).fill(0.1))).toBe(1.0);
    expect(pySum([1e100, 1.0, -1e100])).toBe(1.0);
    expect(pySum([])).toBe(0);
  });
  test("str.splitlines: every break, no trailing empty line", () => {
    expect(splitlines("")).toEqual([]);
    expect(splitlines("a\n")).toEqual(["a"]);
    expect(splitlines("a\r\n\nb\rc")).toEqual(["a", "", "b", "c"]);
  });
  test("repr of a str picks its quotes as Python does", () => {
    expect(repr("wish")).toBe("'wish'");
    expect(repr("it's")).toBe(`"it's"`);
    expect(repr("a\nb")).toBe("'a\\nb'");
  });
  test("isoformat, and fromisoformat's zone or none", () => {
    expect(iso(Date.UTC(2026, 10, 20, 12))).toBe("2026-11-20T12:00:00+00:00");
    expect(datetimeFromIso("2026-11-20T13:00:00+01:00")).toEqual({ t: Date.UTC(2026, 10, 20, 12), zoned: true });
    expect(datetimeFromIso("2026-11-20T12:00").zoned).toBe(false);
    expect(() => datetimeFromIso("2026-02-30")).toThrow();
  });
});
