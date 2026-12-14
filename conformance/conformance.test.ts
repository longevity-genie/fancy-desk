/**
 * The port against the kit (docs/DECISIONS.md D4): the fixture written afresh, read by buildExport, and the
 * document compared key for key with what the kit's export.py printed for the same fixture (expected.json, written by
 * conformance/kit.ts), at the kit version .claude/settings.json pins.
 */

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildExport } from "../src/lib/kit/export";
import { parseWhen } from "../src/lib/kit/deskfile";
import { NOW, writeFixture } from "./fixture";
import { fsSource } from "./source";
import { sharedReads } from "../src/lib/desk";

const here = new URL(".", import.meta.url).pathname;
const expected = JSON.parse(readFileSync(join(here, "expected.json"), "utf8")) as {
  status: number;
  doc: { desk: Record<string, unknown>; questions: { number: number }[] } & Record<string, unknown>;
};
const tmp = mkdtempSync(join(tmpdir(), "fancy-desk-conformance-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const { desk, gh } = writeFixture(tmp);
const result = await buildExport(fsSource(desk, gh), parseWhen(NOW));
const doc = result.doc as typeof expected.doc;
delete doc.desk["mover"];
delete doc.desk["read"];
// the page's way of reading (load() in Desk.tsx): one read per state shared, the closed issues and reactions started first
const shared = sharedReads(fsSource(desk, gh), "o/desk");
shared.prefetch();
const sharedDoc = (await buildExport(shared.source, parseWhen(NOW))).doc as typeof expected.doc;
delete sharedDoc.desk["mover"];
delete sharedDoc.desk["read"];

describe("the port prints the kit's document", () => {
  test("expected.json comes from the kit version this repository pins", () => {
    const settings = JSON.parse(readFileSync(join(here, "..", ".claude", "settings.json"), "utf8")) as {
      extraKnownMarketplaces: Record<string, { source: { ref: string } }>;
    };
    const pinned = settings.extraKnownMarketplaces["agent-seat-blueprints"]!.source.ref;
    expect(readFileSync(join(here, "expected.kit"), "utf8").trim()).toBe(pinned);
  });

  test("the same exit status", () => {
    expect(result.status).toBe(expected.status as 0 | 1 | 3);
  });

  test("the same questions, in the same order", () => {
    expect(doc.questions.map((q) => q.number)).toEqual(expected.doc.questions.map((q) => q.number));
  });

  // one test per question and per top-level key, so a difference names where it is
  for (const q of expected.doc.questions) {
    test(`question #${q.number}`, () => {
      expect(doc.questions.find((x) => x.number === q.number)).toEqual(q);
    });
  }
  for (const key of Object.keys(expected.doc).filter((k) => k !== "questions")) {
    test(`key ${key}`, () => {
      expect(doc[key]).toEqual(expected.doc[key]);
    });
  }

  test("no key the kit does not print, but the inbox's unknown where a source cannot read it", () => {
    expect(Object.keys(doc).sort()).toEqual(Object.keys(expected.doc).sort());
  });
});

describe("the page's shared, prefetched reads", () => {
  test("give the very document the plain source gives", () => {
    expect(sharedDoc.questions.length).toBeGreaterThan(0);
    expect(sharedDoc).toEqual(doc);
  });
});
