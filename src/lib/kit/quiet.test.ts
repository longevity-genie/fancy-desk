/**
 * The person's quiet hours across a clock change, where the conformance fixture's 22:00 start cannot reach: a
 * window that starts inside the hour a clock change skips or repeats. The expected instants are what the kit's own
 * deskfile.answer_by and QuietHours.waking_day printed for the same inputs, at v0.1.344.
 */

import { describe, expect, test } from "bun:test";
import { answerBy, quietFromCard, wakingDay } from "./deskfile";
import { iso, isoDate } from "./py";

const cases: [string, string, string, string, boolean, string][] = [
  // start, end, the default's instant, answer_by, in quiet hours, its waking day
  ["02:30", "07:00", "2026-03-29T04:00:00Z", "2026-03-29T01:00:00+00:00", true, "2026-03-28"], // the start skipped
  ["02:30", "07:00", "2026-10-25T03:00:00Z", "2026-10-25T01:30:00+00:00", true, "2026-10-24"], // the start repeated
  ["02:30", "07:00", "2026-10-25T00:45:00Z", "2026-10-25T00:30:00+00:00", true, "2026-10-24"], // inside its first pass
  ["22:00", "07:00", "2026-03-29T03:00:00Z", "2026-03-28T21:00:00+00:00", true, "2026-03-28"],
  ["01:00", "02:00", "2026-06-01T12:00:00Z", "2026-06-01T12:00:00+00:00", false, "2026-06-01"],
];

describe("answerBy, as the kit's answer_by", () => {
  for (const [start, end, at, by, asleep, day] of cases) {
    test(`${start}-${end} at ${at}`, () => {
      const [hours, why] = quietFromCard({ timezone: "Europe/Berlin", quiet_start: start, quiet_end: end });
      expect(why).toBe("");
      const t = Date.parse(at);
      const [got, quiet] = answerBy(t, hours);
      expect([iso(got), quiet, isoDate(wakingDay(hours!, t))]).toEqual([by, asleep, day]);
    });
  }

  test("a card it cannot read says why, and nothing is computed", () => {
    expect(quietFromCard({ timezone: "Europe/Berlin", quiet_start: "7:00", quiet_end: "08:00" })[1]).toBe(
      "The card's quiet_start must be a time in HH:MM format.",
    );
    expect(quietFromCard({ timezone: "Nowhere/Else", quiet_start: "07:00", quiet_end: "08:00" })[1]).toBe(
      "The card's timezone is missing or unreadable.",
    );
    expect(quietFromCard({ timezone: "Europe/Berlin", quiet_start: "07:00" })[1]).toBe("The card is missing quiet_end.");
    expect(quietFromCard({ timezone: "Europe/Berlin", quiet_start: "07:00", quiet_end: "07:00" })[1]).toBe(
      "The card's quiet_start and quiet_end are identical.",
    );
    expect(answerBy(0, null)).toEqual([null, null]);
  });
});
