import { describe, expect, test } from "bun:test";
import { deskEntry, readEntry, spokenAge } from "./provenance";

const now = Date.parse("2026-12-14T12:00:00Z");
const before = (ms: number) => new Date(now - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe("spokenAge", () => {
  test("each step at its boundary", () => {
    const cases: [number, string][] = [
      [0, "moments"],
      [59_999, "moments"],
      [MIN, "a minute"],
      [2 * MIN, "2 minutes"],
      [59 * MIN, "59 minutes"],
      [HOUR, "an hour"],
      [2 * HOUR, "2 hours"],
      [DAY, "a day"],
      [13 * DAY, "13 days"],
      [14 * DAY, "2 weeks"],
      [30 * DAY, "4 weeks"],
    ];
    for (const [ms, want] of cases) expect([ms, spokenAge(before(ms), now)]).toEqual([ms, want]);
  });

  test("missing, unreadable and future times are age unknown, never moments", () => {
    expect(spokenAge(null, now)).toBe("age unknown");
    expect(spokenAge("yesterday", now)).toBe("age unknown");
    expect(spokenAge(new Date(now + 10 * MIN).toISOString(), now)).toBe("age unknown");
  });
});

describe("deskEntry", () => {
  const base = { desk: "o/desk", login: "me", at: before(5 * MIN), unknown: null, tz: "Europe/Berlin", quietUnknown: null };

  test("a whole reading is Current, and names the desk and the reader", () => {
    const e = deskEntry(base);
    expect(e.state).toBe("Current");
    expect(e.why).toBeNull();
    expect(e.from).toContain("o/desk");
    expect(e.from).toContain("me");
  });

  test("an unknown reading is Unknown with its reason, over a missing zone or quiet hours", () => {
    const e = deskEntry({ ...base, unknown: "the card does not read", tz: null, quietUnknown: "x" });
    expect([e.state, e.why]).toEqual(["Unknown", "the card does not read"]);
  });

  test("a missing zone or unreadable quiet hours is Partial, saying which", () => {
    expect(deskEntry({ ...base, tz: null }).state).toBe("Partial");
    const q = deskEntry({ ...base, quietUnknown: "The card's quiet_end is not HH:MM." });
    expect([q.state, q.why]).toEqual(["Partial", "The card's quiet_end is not HH:MM."]);
  });
});

describe("readEntry", () => {
  const from = "GitHub";
  test("nothing to say while reading", () => {
    expect(readEntry("Stats", from, { loading: true, error: undefined, at: null, unknown: null })).toBeNull();
  });
  test("a failed read is Unknown with the failure's words and no time", () => {
    const e = readEntry("Stats", from, { loading: false, error: new Error("rate limited"), at: before(MIN), unknown: null });
    expect([e?.state, e?.why, e?.at]).toEqual(["Unknown", "rate limited", null]);
  });
  test("a read answering unknown is Unknown, keeping its time", () => {
    const at = before(MIN);
    const e = readEntry("Stats", from, { loading: false, error: undefined, at, unknown: "no card" });
    expect([e?.state, e?.why, e?.at]).toEqual(["Unknown", "no card", at]);
  });
  test("a read with no time is never Current", () => {
    expect(readEntry("Stats", from, { loading: false, error: undefined, at: null, unknown: null })?.state).toBe("Unknown");
    expect(readEntry("Stats", from, { loading: false, error: undefined, at: before(MIN), unknown: null })?.state).toBe("Current");
  });
});
