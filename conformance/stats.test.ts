/**
 * The port of the kit's stats against the kit (docs/DECISIONS.md D4): the fixture written afresh, read by buildStats,
 * and the document compared figure by figure and row by row with what the kit's stats.py --json printed for the same
 * fixture at the same --now (expected-stats.json, written by conformance/kit.ts).
 */

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildStats } from "../src/lib/kit/stats";
import { parseWhen } from "../src/lib/kit/deskfile";
import { NOW, writeFixture } from "./fixture";
import { fsSource } from "./source";

const here = new URL(".", import.meta.url).pathname;
const expected = JSON.parse(readFileSync(join(here, "expected-stats.json"), "utf8")) as {
  status: number;
  doc: { figures: Record<string, unknown>; rows: { number: number }[] } & Record<string, unknown>;
};
const tmp = mkdtempSync(join(tmpdir(), "fancy-desk-stats-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const { desk, gh } = writeFixture(tmp);
const result = await buildStats(fsSource(desk, gh), parseWhen(NOW));
const doc = result.doc as typeof expected.doc;

describe("the port prints the kit's stats", () => {
  test("the same exit status, and the same keys", () => {
    expect(result.status).toBe(expected.status as 0 | 3);
    expect(Object.keys(doc).sort()).toEqual(Object.keys(expected.doc).sort());
  });

  test("the same rows, in the same order", () => {
    expect(doc.rows.map((r) => r.number)).toEqual(expected.doc.rows.map((r) => r.number));
  });

  for (const key of Object.keys(expected.doc.figures)) {
    test(`figure ${key}`, () => {
      expect(doc.figures[key]).toEqual(expected.doc.figures[key]);
    });
  }
  for (const r of expected.doc.rows) {
    test(`row #${r.number}`, () => {
      expect(doc.rows.find((x) => x.number === r.number)).toEqual(r);
    });
  }

  test("a desk that cannot be read is unknown, never empty figures", async () => {
    const broken = { ...fsSource(desk, gh), file: async () => null };
    const out = await buildStats(broken, parseWhen(NOW));
    expect(out.status).toBe(3);
    expect(Object.keys(out.doc)).toEqual(["unknown"]);
  });
});
